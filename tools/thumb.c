// Interpreter for the integer subset of ARMv6-M (Arm DDI 0419).
// Thumb ALU, shifts, extensions, byte reversals, loads/stores, stack,
// B/Bcc, BX/BLX (register), BL (immediate) and NOP. No system instructions,
// exceptions, peripherals or other hints. No submitted code runs on the host.
// Input: LE32 image length, Flash image, then LE32 code points until EOF.
// Output per call: LE32 instruction count, LE32 r0, first 18 bytes of RAM.
#include <inttypes.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum {
    FLASH = 0x08000000, RAM = 0x20000000, RETURN = 0x10000000,
    SP = 13, LR = 14, PC = 15, LIMIT = 100000
};

static uint8_t image[1 << 20];
static uint32_t length, unicode, pc;
static struct {
    uint32_t r[16];
    bool n, z, c, v;
    uint8_t ram[4096];
} cpu;

_Noreturn static void fault(const char *message) {
    fprintf(stderr, "U+%04" PRIX32 " at 0x%08" PRIX32 ": %s\n", unicode, pc, message);
    exit(EXIT_FAILURE);
}

static uint32_t unpack(const uint8_t *p, unsigned size) {
    uint32_t value = 0;
    for (unsigned i = 0; i < size; i++) value |= (uint32_t)p[i] << (8 * i);
    return value;
}

static void pack(uint8_t *p, unsigned size, uint32_t value) {
    for (unsigned i = 0; i < size; i++) p[i] = (uint8_t)(value >> (8 * i));
}

static uint32_t fetch(uint32_t address) {
    uint32_t offset = address - FLASH;
    if ((address & 1) || offset >= length || length - offset < 2)
        fault("instruction fetch outside Flash or unaligned");
    return unpack(image + offset, 2);
}

static uint32_t load(uint32_t address, unsigned size) {
    if (address & (size - 1)) fault("unaligned load");
    uint32_t offset = address - RAM;
    if (offset <= sizeof cpu.ram - size) return unpack(cpu.ram + offset, size);
    offset = address - FLASH;
    if (offset >= length || length - offset < size) fault("load outside Flash and RAM");
    return unpack(image + offset, size);
}

static void store(uint32_t address, unsigned size, uint32_t value) {
    if (address & (size - 1)) fault("unaligned store");
    uint32_t offset = address - RAM;
    if (offset > sizeof cpu.ram - size) fault("store outside RAM");
    pack(cpu.ram + offset, size, value);
}

// All guest arithmetic wraps in 32 bits. Avoid signed overflow and signed shifts.
static uint32_t extend(uint32_t x, unsigned bits) {
    uint32_t sign = 1u << (bits - 1);
    return ((x & (2 * sign - 1)) ^ sign) - sign;
}

static uint32_t flags(uint32_t x) {
    cpu.z = x == 0;
    cpu.n = x >> 31;
    return x;
}

static uint32_t add(uint32_t x, uint32_t y, bool carry) {
    uint64_t sum = (uint64_t)x + y + carry;
    uint32_t result = (uint32_t)sum;
    cpu.c = sum >> 32;
    cpu.v = (~(x ^ y) & (result ^ x)) >> 31;
    return flags(result);
}

static uint32_t shift(unsigned kind, uint32_t x, unsigned amount) {
    if (!amount) return flags(x);
    if (kind == 0) {  // LSL
        cpu.c = amount <= 32 && ((x >> (32 - amount)) & 1);
        return flags(amount < 32 ? x << amount : 0);
    }
    if (kind == 3) {  // ROR
        amount &= 31;
        if (amount) x = (x >> amount) | (x << (32 - amount));
        cpu.c = x >> 31;
        return flags(x);
    }
    // LSR and ASR
    uint32_t fill = kind == 2 ? 0u - (x >> 31) : 0;
    cpu.c = amount <= 32 ? (x >> (amount - 1)) & 1 : fill & 1;
    return flags(amount < 32 ? (x >> amount) | (fill << (32 - amount)) : fill);
}

static bool condition(unsigned code) {
    bool base;
    switch (code >> 1) {
    case 0: base = cpu.z; break;
    case 1: base = cpu.c; break;
    case 2: base = cpu.n; break;
    case 3: base = cpu.v; break;
    case 4: base = cpu.c && !cpu.z; break;
    case 5: base = cpu.n == cpu.v; break;
    default: base = cpu.n == cpu.v && !cpu.z; break;
    }
    return base != (code & 1);
}

static void alu(unsigned op, uint32_t *rd, uint32_t m) {
    uint32_t d = *rd;
    switch (op) {
    case 0: *rd = flags(d & m); break;
    case 1: *rd = flags(d ^ m); break;
    case 2: case 3: case 4: *rd = shift(op - 2, d, m & 255); break;
    case 5: *rd = add(d, m, cpu.c); break;
    case 6: *rd = add(d, ~m, cpu.c); break;
    case 7: *rd = shift(3, d, m & 255); break;
    case 8: flags(d & m); break;  // TST
    case 9: *rd = add(0, ~m, true); break;
    case 10: add(d, ~m, true); break;
    case 11: add(d, m, false); break;
    case 12: *rd = flags(d | m); break;
    case 13: *rd = flags(d * m); break;
    case 14: *rd = flags(d & ~m); break;
    case 15: *rd = flags(~m); break;
    }
}

static void exchange(uint32_t target) {
    if (!(target & 1)) fault("expected a Thumb branch target");
    cpu.r[PC] = target & ~1u;
}

static void special(unsigned ins) {
    unsigned d = (ins & 7) | ((ins >> 4) & 8), m = (ins >> 3) & 15;
    uint32_t *r = cpu.r;
    uint32_t left = d == PC ? pc + 4 : r[d], value = m == PC ? pc + 4 : r[m];
    switch ((ins >> 8) & 3) {
    case 0: // ADD
        if (d == PC && m == PC) fault("invalid ADD");
        value += left;
        break;
    case 1: // CMP
        if (m == PC || d == PC || (m < 8 && d < 8)) fault("invalid CMP");
        add(left, ~value, true);
        return;
    case 2: break; // MOV
    case 3: // BX, BLX
        if ((ins & 7) || m == PC) fault("invalid BX or BLX");
        if (ins & 128) r[LR] = (pc + 2) | 1;
        exchange(value);
        return;
    }
    r[d] = d == PC ? value & ~1u : value;
}

static void multiple(unsigned ins, bool stack) {
    uint32_t *r = cpu.r;
    bool read = (ins & 0x800) != 0;
    unsigned base = stack ? SP : (ins >> 8) & 7;
    unsigned mask = ins & 255;
    if (stack && (ins & 256)) mask |= 1u << (read ? PC : LR);
    if (!mask) fault("empty register list");
    unsigned bit = 1u << base;
    if (!read && (mask & bit) && (mask & (bit - 1))) fault("ambiguous STM writeback");
    uint32_t address = r[base];
    if (stack && !read) {
        for (unsigned bits = mask; bits; bits &= bits - 1) address -= 4;
        r[SP] = address;
    }
    for (unsigned i = 0; i < 16; i++) {
        if (!(mask & (1u << i))) continue;
        if (!read) store(address, 4, r[i]);
        else if (i == PC) exchange(load(address, 4));
        else r[i] = load(address, 4);
        address += 4;
    }
    if (stack ? read : !(read && (mask & bit))) r[base] = address;
}

static void step(void) {
    uint32_t *r = cpu.r;
    unsigned ins = fetch(pc);
    r[PC] = pc + 2;
    unsigned d = ins & 7, n = (ins >> 3) & 7, m = (ins >> 6) & 7;
    unsigned t = (ins >> 8) & 7, imm = ins & 255;
    if (ins < 0x1800) { // shift by immediate, encoded zero means 32 for right shifts
        unsigned op = ins >> 11, amount = (ins >> 6) & 31;
        r[d] = shift(op, r[n], op && !amount ? 32 : amount);
    } else if (ins < 0x2000) {
        uint32_t y = (ins & 0x400) ? m : r[m];
        r[d] = (ins & 0x200) ? add(r[n], ~y, true) : add(r[n], y, false);
    } else if (ins < 0x4000) {
        switch ((ins >> 11) & 3) {
        case 0: r[t] = flags(imm); break;
        case 1: add(r[t], ~imm, true); break;
        case 2: r[t] = add(r[t], imm, false); break;
        case 3: r[t] = add(r[t], ~imm, true); break;
        }
    } else if (ins < 0x4400) {
        alu((ins >> 6) & 15, &r[d], r[n]);
    } else if (ins < 0x4800) {
        special(ins);
    } else if (ins < 0x5000) {
        r[t] = load(((pc + 4) & ~3u) + imm * 4, 4);
    } else if (ins < 0x6000) {
        uint32_t address = r[n] + r[m];
        switch ((ins >> 9) & 7) {
        case 0: store(address, 4, r[d]); break;
        case 1: store(address, 2, r[d]); break;
        case 2: store(address, 1, r[d]); break;
        case 3: r[d] = extend(load(address, 1), 8); break;
        case 4: r[d] = load(address, 4); break;
        case 5: r[d] = load(address, 2); break;
        case 6: r[d] = load(address, 1); break;
        case 7: r[d] = extend(load(address, 2), 16); break;
        }
    } else if (ins < 0xa000) {
        unsigned kind = ins >> 12;
        unsigned size = kind == 7 ? 1 : kind == 8 ? 2 : 4;
        uint32_t address = kind == 9 ? r[SP] + imm * 4 : r[n] + ((ins >> 6) & 31) * size;
        unsigned rt = kind == 9 ? t : d;
        if (ins & 0x800) r[rt] = load(address, size);
        else store(address, size, r[rt]);
    } else if (ins < 0xb000) {
        r[t] = ((ins & 0x800) ? r[SP] : (pc + 4) & ~3u) + imm * 4;
    } else if (ins < 0xb100) {
        uint32_t amount = (ins & 127) * 4;
        r[SP] += (ins & 128) ? 0u - amount : amount;
    } else if ((ins & 0xff00) == 0xb200) {
        unsigned bits = (ins & 64) ? 8 : 16;
        r[d] = (ins & 128) ? r[n] & ((1u << bits) - 1) : extend(r[n], bits);
    } else if ((ins & 0xf600) == 0xb400) {
        multiple(ins, true);
    } else if ((ins & 0xff00) == 0xba00) {
        uint32_t x = r[n];
        uint32_t pairs = ((x & 0x00ff00ffu) << 8) | ((x & 0xff00ff00u) >> 8);
        switch ((ins >> 6) & 3) {
        case 0: r[d] = (pairs << 16) | (pairs >> 16); break;
        case 1: r[d] = pairs; break;
        case 2: fault("invalid REV");
        case 3: r[d] = extend(pairs, 16); break;
        }
    } else if (ins == 0xbf00) {
        return;
    } else if ((ins & 0xf000) == 0xc000) {
        multiple(ins, false);
    } else if (ins >= 0xd000 && ins < 0xde00) {
        if (condition((ins >> 8) & 15)) r[PC] = pc + 4 + extend(imm, 8) * 2;
    } else if ((ins & 0xf800) == 0xe000) {
        r[PC] = pc + 4 + extend(ins, 11) * 2;
    } else if ((ins & 0xf800) == 0xf000) {
        unsigned second = fetch(pc + 2);
        if ((second & 0xd000) != 0xd000) fault("invalid BL");
        unsigned s = (ins >> 10) & 1;
        unsigned i1 = 1 ^ s ^ ((second >> 13) & 1);
        unsigned i2 = 1 ^ s ^ ((second >> 11) & 1);
        unsigned offset = (s << 24) | (i1 << 23) | (i2 << 22)
                          | ((ins & 1023) << 12) | ((second & 2047) << 1);
        r[LR] = (pc + 4) | 1;
        r[PC] = pc + 4 + extend(offset, 25);
    } else {
        fault("unsupported Thumb instruction");
    }
}

static uint32_t saved(unsigned i) {
    return 0xa5a50000u + i;
}

static void run(void) {
    memset(&cpu, 0, sizeof cpu);
    cpu.r[0] = unicode;
    cpu.r[1] = RAM;
    for (unsigned i = 4; i <= 11; i++) cpu.r[i] = saved(i);
    cpu.r[SP] = RAM + sizeof cpu.ram;
    cpu.r[LR] = RETURN | 1;
    cpu.r[PC] = FLASH;
    uint32_t count = 0;
    while (cpu.r[PC] != RETURN) {
        pc = cpu.r[PC];
        if (++count > LIMIT) fault("instruction limit exceeded");
        step();
        uint32_t sp = cpu.r[SP];
        if ((sp & 3) || sp - RAM > sizeof cpu.ram) fault("invalid stack pointer");
    }
    if (cpu.r[SP] != RAM + sizeof cpu.ram) fault("SP not restored");
    for (unsigned i = 4; i <= 11; i++)
        if (cpu.r[i] != saved(i)) fault("callee-saved register not restored");
    uint8_t result[26];
    pack(result, 4, count);
    pack(result + 4, 4, cpu.r[0]);
    memcpy(result + 8, cpu.ram, 18);
    if (fwrite(result, 1, sizeof result, stdout) != sizeof result) fault("output error");
}

int main(void) {
    uint8_t word[4];
    if (fread(word, 1, 4, stdin) != 4) fault("missing image length");
    length = unpack(word, 4);
    if (!length || length > sizeof image) fault("invalid image length");
    if (fread(image, 1, length, stdin) != length) fault("truncated image");
    for (;;) {
        size_t n = fread(word, 1, 4, stdin);
        if (!n && feof(stdin) && !ferror(stdin)) break;
        if (n != 4) fault("truncated code point");
        unicode = unpack(word, 4);
        run();
    }
    return fflush(stdout) ? EXIT_FAILURE : EXIT_SUCCESS;
}
