"""Display WOFF2 sizes without losing a one-byte difference."""


def format_kb(byte_count):
    whole, fraction = divmod(byte_count, 1_000)
    return f"{whole:,}.{fraction:03d} KB"
