#include <algorithm>
#include <cmath>
#include <cstdio>
#include <unordered_map>
#include <vector>
using namespace std;

#include "point.h"

Point points[pointCount + 200];
int glyphBegin[pointCount + 200], contourBegin[pointCount + 200], contourEnd[pointCount + 200],
    repeatDistance[pointCount + 200][2], displacement[pointCount + 200][2];
int symbols[pointCount + 200];
int to[pointCount + 200], how[pointCount + 200];
double cost[pointCount + 200], base[pointCount][2], dif[10000];
int main() {
  const int lim = 512, maxN = pointCount;
  FILE *input = fopen("raw.dat", "rb");
  if (!input || fread(points, sizeof(Point), pointCount, input) != pointCount)
    return 1;
  fclose(input);
  for (int i = 0; i < pointCount; i++) {
    glyphBegin[i] = points[i].tag == 3 ? i : glyphBegin[i - 1];
    contourBegin[i] = points[i].tag ? i : contourBegin[i - 1];
    if (points[i].end)
      for (int j = contourBegin[i]; j <= i; j++)
        contourEnd[j] = i;
    for (int a : {0, 1}) {
      for (int j = i - 1; j >= glyphBegin[i]; j--)
        if (points[j].xy[a] == points[i].xy[a]) {
          repeatDistance[i][a] = i - j;
          break;
        }
      displacement[i][a] = points[i].xy[a] - (points[i].tag ? 0 : points[i - 1].xy[a]);
    }
    symbols[i] = points[i].sym + 18 * points[i].tag;
    cost[i + 1] = 1e15;
  }
  // Estimate the price of an error with a mixture of Cauchy densities.
  for (int i = 0; i < 10000; i++) {
    auto bell = [&](float s) { return 1. / (3.141593 * s * (1 + (i / s) * (i / s))); };
    dif[i] = -log2(bell(.9) * .13 + bell(2) * .23 + bell(6) * .34 + bell(18) * .2 + bell(60) * .1);
  }

  for (int i = 0; i < pointCount; i++) {
    for (int a : {0, 1}) {
      if (!points[i].tag && !points[i].dir(a))
        continue;
      if (i > contourBegin[i] && points[i].xy[a] == points[contourBegin[i]].xy[a] &&
          points[contourBegin[i]].dir(a) == 0) {
        bool last = true;
        for (int j = i + 1; j <= contourEnd[i]; j++)
          if (points[j].dir(a))
            last = false;
        if (last)
          continue;
      }

      int t = abs(displacement[i][a]);
      base[i][a] = repeatDistance[i][a] ? min(7., 1.7 + log2(repeatDistance[i][a]))
                   : points[i].tag      ? 10.5
                                        : (t < 200   ? 7.95
                                           : t < 500 ? 9.1
                                                     : 10.15);
    }
  }
  // Dynamic programming compares literal costs with references to runs
  // of 5..250 points having the same directions and curve flags. A shorter
  // rank in the matching set also costs fewer bits. Only the encoder searches.
  unordered_map<unsigned, vector<int>> dict;
  for (int i = 0; i < maxN; i++) {
    if (cost[i] + base[i][0] + base[i][1] + .12 < cost[i + 1]) {
      cost[i + 1] = cost[i] + base[i][0] + base[i][1] + .12;
      to[i + 1] = i;
      how[i + 1] = -1;
    }
    unsigned id = 0;
    for (int j = 0; j < 5; j++)
      id = id * 73 + symbols[i + j] + 1;
    auto &vs = dict[id];
    int k = 0;
    int count[300] = {};
    for (int ti = int(vs.size()) - 1; ti >= 0 && k < lim; ti--, k++) {
      int j = vs[ti];
      double s = cost[i];
      int len = 0;
      int off[2] = {0, 0};
      for (; len < 250 && i + len < maxN && symbols[i + len] == symbols[j + len]; len++) {
        int m = i + len, n = j + len;
        int rank = count[len]++;
        for (int a : {0, 1}) {
          if (base[m][a] == 0)
            continue;
          int err = points[m].xy[a] - points[n].xy[a];
          int delta = abs(displacement[m][a] - displacement[n][a]);
          float v = min({dif[abs(err)] + 1.7, dif[delta] + .05, dif[abs(err - off[a])] + 1.2});
          if ((repeatDistance[m][a] && repeatDistance[m][a] == repeatDistance[n][a] &&
               repeatDistance[m][a] <= len))
            s += .15;
          else
            s += min(base[m][a] + 1.6, double(v));
          if (!len || points[m].tag)
            off[a] = err;
        }
        double L = s + 5 + log2(len + 1) + log2(rank + 1) * 1.08 - 2;
        if (len >= 4 && L < cost[m + 1]) {
          cost[m + 1] = L;
          to[m + 1] = i;
          how[m + 1] = j;
        }
      }
    }
    vs.push_back(i);
  }
  FILE *f = fopen("refs", "wb");
  vector<int> sourcePoint(maxN, -1);
  for (int i = maxN; i > 0; i = to[i])
    if (how[i] != -1)
      for (int j = to[i]; j < i; j++)
        sourcePoint[j] = how[i] + j - to[i];
  if (!f || fwrite(sourcePoint.data(), 4, maxN, f) != size_t(maxN) || fclose(f))
    return 1;
}
