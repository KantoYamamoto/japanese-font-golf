#pragma once

// In memory each point spans eight bytes. The symbols encode the signs
// of both deltas (cyclic within a contour) and the on-curve flag.
struct Point {
  short xy[2];
  unsigned char sym, tag, end, last;
  int dir(int a) { return (a ? sym / 3 : sym) % 3 - 1; }
};
static_assert(sizeof(Point) == 8 && sizeof(int) == 4);
const int pointCount = 543087;
