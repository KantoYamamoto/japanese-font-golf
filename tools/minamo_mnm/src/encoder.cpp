#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>

using std::abs;
using std::clamp;
using std::max;
using std::min;
using U = uint32_t;
constexpr bool reading = false;

// Binary range coder. The decoder consumes the same high bytes whenever
// the upper and lower interval endpoints agree on their leading byte.
struct Range {
  U lo = 0, hi = ~0u;
  FILE *stream;

  int bit(int y, U p) {
    p = clamp(p, 1u, 65535u);
    auto len = uint64_t(hi - lo) + 1;
    U mid = lo + clamp<uint64_t>((len * p) >> 16, 1, len - 1);
    if (y)
      hi = mid - 1;
    else
      lo = mid;
    while ((hi ^ lo) < (1u << 24)) {
      putc(lo >> 24, stream);
      lo <<= 8;
      hi = hi * 256 + 255;
    }
    return y;
  }

  bool finish() {
    for (int i = 3; i >= 0; --i)
      putc(lo >> (8 * i), stream);
    return !ferror(stream) && fclose(stream) == 0;
  }
} rc;

#include "model.h"

static bool load(const char *path, void *items, size_t width) {
  FILE *input = fopen(path, "rb");
  if (!input)
    return false;
  auto count = fread(items, width, pointCount, input);
  return fclose(input) == 0 && count == pointCount;
}

int main() {
  if (!load("raw.dat", points, sizeof(Point)) || !load("refs", sourcePoint, sizeof(int)))
    return 1;
  rc.stream = fopen("outlines", "wb");
  if (!rc.stream)
    return 1;
  shape();
  memset(counts, 0, sizeof counts);
  matches();
  coords();
  return rc.finish() ? 0 : 1;
}
