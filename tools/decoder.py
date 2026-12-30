"""Run a self-contained outline decoder. Never link WASI or pass host data."""
import wasmtime

MEMORY_LIMIT = 128 * 1024 * 1024
OUTPUT_LIMIT = 8 * 1024 * 1024
FUEL = 250_000_000_000


def _engine():
    options = wasmtime.Config()
    options.consume_fuel = True
    options.parallel_compilation = False
    options.wasm_threads = False
    options.wasm_multi_memory = False
    options.wasm_memory64 = False
    options.wasm_relaxed_simd = False
    options.cranelift_nan_canonicalization = True
    # The default virtual address reservation alone exceeds the Linux worker limit.
    options.memory_reservation = MEMORY_LIMIT
    options.memory_reservation_for_growth = 0
    options.memory_guard_size = 65536
    options.memory_init_cow = False
    return wasmtime.Engine(options)


def _function(exports, store, name):
    function = exports.get(name)
    if isinstance(function, wasmtime.Func):
        signature = function.type(store)
        if not signature.params and signature.results == [wasmtime.ValType.i32()]:
            return function
    raise ValueError(f"Expected an exported {name}() -> i32")


def decode_module(data):
    """The module owns all inputs and returns a single font in its own memory."""
    if not data.startswith(b"\0asm\x01\0\0\0"):
        raise ValueError("Expected a binary WebAssembly module")
    try:
        with _engine() as engine, wasmtime.Store(engine) as store:
            store.set_limits(memory_size=MEMORY_LIMIT, table_elements=65536,
                             instances=1, tables=1, memories=1)
            store.set_fuel(FUEL)
            with wasmtime.Module(engine, data) as module:
                if module.imports:
                    raise ValueError("WebAssembly imports are not allowed")
                exports = wasmtime.Instance(store, module, []).exports(store)
                memory = exports.get("memory")
                if not isinstance(memory, wasmtime.Memory):
                    raise ValueError("Expected exported memory")
                decode = _function(exports, store, "decode")
                size = _function(exports, store, "size")
                offset = decode(store)
                length = size(store)
                if not 0 < length <= OUTPUT_LIMIT:
                    raise ValueError("Decoded size must be between 1 byte and 8 MiB")
                if offset < 0 or offset + length > memory.data_len(store):
                    raise ValueError("Decoded font is outside module memory")
                font = bytes(memory.read(store, offset, offset + length))
    except (wasmtime.Trap, wasmtime.WasmtimeError) as exc:
        raise ValueError("Invalid WebAssembly module, execution trap or resource limit") from exc
    if not font.startswith((b"\0\1\0\0", b"wOF2")):
        raise ValueError("Decoder must return a TrueType font (TTF or WOFF2)")
    return font
