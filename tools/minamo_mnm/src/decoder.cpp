using U = unsigned;
using uint16_t = unsigned short;
using int64_t = long long;
using uint64_t = unsigned long long;
constexpr bool reading = true;
#define assert(test)                                                                               \
  do {                                                                                             \
    if (!(test))                                                                                   \
      __builtin_trap();                                                                            \
  } while (false)
template <class T> T max(T a, T b) { return a > b ? a : b; }
template <class T> T min(T a, T b) { return a < b ? a : b; }
template <class T> T clamp(T a, T b, T c) { return max(b, min(a, c)); }
int abs(int a) { return a < 0 ? -a : a; }

// A complete Minamo release, including the Unicode map, metrics and names.
using Byte = unsigned char;
const Byte archive[] = {
#embed "Minamo.mnm"
};
static constexpr unsigned HeaderSize = 38, MetadataSize = 4009;
static const Byte *metadata = archive + HeaderSize;
static const Byte *packet = archive + HeaderSize + MetadataSize;
static constexpr unsigned PacketSize = sizeof(archive) - HeaderSize - MetadataSize;
static_assert(PacketSize == 654843);
// Browser implementation for one verified stream per fresh Wasm instance.
struct Range {
  U lo = 0, hi = ~0u, val = 0, pos = 0;
  U next() {
    assert(pos < PacketSize);
    return packet[pos++];
  }
  void init() {
    for (int i = 0; i < 4; i++)
      val = val * 256 + next();
  }
  int bit(int, U p) {
    p = clamp(p, 1u, 65535u);
    auto len = uint64_t(hi - lo) + 1;
    U mid = lo + clamp<uint64_t>((len * p) >> 16, 1, len - 1);
    int y = val < mid;
    if (y)
      hi = mid - 1;
    else
      lo = mid;
    while ((hi ^ lo) < (1u << 24)) {
      val = val * 256 + next();
      lo <<= 8;
      hi = hi * 256 + 255;
    }
    return y;
  }
} rc;

#include "model.h"

// Serialize an unhinted static TrueType font. The table directory is sorted
// by tag. Table checksums include zero padding through the next 4-byte boundary.
constexpr U align4(U size) { return (size + 3) & ~3u; }
static U u16(const Byte *p) { return (U(p[0]) << 8) | p[1]; }
static void put16(Byte *p, U n) {
  p[0] = n >> 8;
  p[1] = n;
}
static void put32(Byte *p, U n) {
  put16(p, n >> 16);
  put16(p + 2, n);
}
static U checksum(const Byte *p, U length) {
  U sum = 0;
  for (U i = 0; i < length; i += 4)
    sum += (u16(p + i) << 16) | u16(p + i + 2);
  return sum;
}
static bool bit(const Byte *bits, U i) { return (bits[i >> 3] >> (i & 7)) & 1; }
constexpr U glyphCount = 6975; // .notdef followed by the 6,974 requested characters
constexpr U tableCount = 11;
Byte font[3 * 1024 * 1024];
bool empty[glyphCount];
static U length;
static U cursor = 12 + 16 * tableCount;
static U tables;

static Byte *beginTable(const char *tag) {
  Byte *record = font + 12 + tables * 16;
  __builtin_memcpy(record, tag, 4);
  put32(record + 8, cursor);
  return font + cursor;
}
static void endTable(U size) {
  Byte *record = font + 12 + tables++ * 16;
  put32(record + 4, checksum(font + cursor, size));
  put32(record + 12, size);
  cursor += align4(size);
}
static Byte *copyFixed(const Byte *source) {
  Byte *out = beginTable(reinterpret_cast<const char *>(source));
  U size = u16(source + 4);
  __builtin_memcpy(out, source + 6, size);
  return out;
}

// The Unicode and Windows records share a format 4 subtable. Each run of
// supported codepoints contains a bit mask, including gaps with glyph ID 0.
static void makeCmap(const Byte *runs) {
  Byte *out = beginTable("cmap");
  U n = *runs++ + 1;
  U exponent = 31 - __builtin_clz(n);
  U header[] = {0,
                2,
                0,
                3,
                0,
                20,
                3,
                1,
                0,
                20,
                4,
                0,
                0,
                2 * n,
                2u << exponent,
                exponent,
                2 * n - (2u << exponent)};
  for (U i = 0; i < 17; ++i)
    put16(out + 2 * i, header[i]);
  Byte *ends = out + 34, *starts = ends + 2 * n + 2;
  Byte *deltas = starts + 2 * n, *offsets = deltas + 2 * n;
  Byte *ids = offsets + 2 * n;
  U next = 1;
  empty[0] = true;
  for (U i = 0; i < n - 1; ++i) {
    U first = u16(runs), last = u16(runs + 2);
    runs += 4;
    put16(starts + 2 * i, first);
    put16(ends + 2 * i, last);
    put16(offsets + 2 * i, ids - (offsets + 2 * i));
    for (U cp = first; cp <= last; ++cp) {
      if (bit(runs, cp - first)) {
        empty[next] = cp == 32 || cp == 0x3000;
        put16(ids, next++);
      }
      ids += 2;
    }
    runs += (last - first + 8) / 8;
  }
  put16(starts + 2 * n - 2, 65535);
  put16(ends + 2 * n - 2, 65535);
  put16(deltas + 2 * n - 2, 1);
  put16(out + 22, ids - out - 20);
  assert(next == glyphCount && runs == packet);
  endTable(ids - out);
}

static U offsets[glyphCount + 1];
static int left[glyphCount];
static void makeGlyf() {
  Byte *base = beginTable("glyf");
  U offset = 0, index = 0;
  for (U g = 0; g < glyphCount; ++g) {
    offsets[g] = offset;
    if (empty[g])
      continue;
    Byte *out = base + offset;
    U first = index, count = 0;
    int xmin = 32767, ymin = 32767, xmax = -32768, ymax = -32768;
    do {
      const Point &v = points[index];
      xmin = min<int>(xmin, v.xy[0]);
      xmax = max<int>(xmax, v.xy[0]);
      ymin = min<int>(ymin, v.xy[1]);
      ymax = max<int>(ymax, v.xy[1]);
      if (v.end)
        put16(out + 10 + 2 * count++, index - first);
      ++index;
    } while (!points[index - 1].end || !points[index - 1].last);
    left[g] = xmin;
    put16(out, count);
    put16(out + 2, xmin);
    put16(out + 4, ymin);
    put16(out + 6, xmax);
    put16(out + 8, ymax);
    out += 12 + 2 * count; // zero instruction bytes
    for (U i = first; i < index; ++i)
      *out++ = points[i].sym >= 9;
    // Use long deltas on both axes, retaining every quadratic control point.
    for (int axis = 0; axis < 2; ++axis) {
      int prev = 0;
      for (U i = first; i < index; ++i) {
        int value = points[i].xy[axis];
        put16(out, value - prev);
        prev = value;
        out += 2;
      }
    }
    offset = align4(out - base);
  }
  assert(index == pointCount);
  offsets[glyphCount] = offset;
  endTable(offset);
}

static void makeFont() {
  // Seven fixed tables in tag order: OS/2, gasp, head, hhea, maxp, name, post.
  const Byte *fixed[7], *info = metadata + 1;
  for (auto &record : fixed) {
    record = info;
    info += 6 + u16(info + 4);
  }
  const Byte *widths = info + 2;
  const U longCount = u16(fixed[3] + 6 + 34);
  U header[] = {1, 0, tableCount, 128, 3, 48};
  for (U i = 0; i < 6; ++i)
    put16(font + 2 * i, header[i]);
  auto keep = [&](U i) {
    copyFixed(fixed[i]);
    endTable(u16(fixed[i] + 4));
  };
  keep(0);
  makeCmap(widths + (longCount + 7) / 8);
  keep(1);
  makeGlyf();
  Byte *adjust = copyFixed(fixed[2]) + 8;
  put32(adjust, 0);
  endTable(u16(fixed[2] + 4));
  keep(3);
  Byte *metrics = beginTable("hmtx");
  left[0] = u16(info);
  for (U i = 0; i < glyphCount; ++i) {
    if (i < longCount) {
      put16(metrics, bit(widths, i) ? 1024 : 2048);
      metrics += 2;
    }
    put16(metrics, left[i]);
    metrics += 2;
  }
  endTable(2 * (glyphCount + longCount));
  Byte *loca = beginTable("loca");
  for (U i = 0; i <= glyphCount; ++i)
    put32(loca + 4 * i, offsets[i]);
  endTable(4 * (glyphCount + 1));
  keep(4);
  keep(5);
  keep(6);
  assert(tables == tableCount && cursor == 2977692);
  put32(adjust, 0xb1b0afba - checksum(font, cursor));
  length = cursor;
}

__attribute__((export_name("decode"))) Byte *decode() {
  if (!length) {
    rc.init();
    shape();
    __builtin_memset(counts, 0, sizeof counts);
    matches();
    coords();
    assert(rc.pos == PacketSize);
    makeFont();
  }
  return font;
}
__attribute__((export_name("size"))) U size() { return 2977692; }
