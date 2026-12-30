#pragma once
#include "point.h"

// Both translation units supply a range coder rc. The encoder passes bits
// from the original font, while the decoder reads them from the archive.
Point points[pointCount + 260];
int glyphBegin[pointCount + 260], contourBegin[pointCount + 260], contourEnd[pointCount + 260],
    displacement[pointCount + 260][2], last[pointCount + 260][2], sourcePoint[pointCount + 260],
    symbols[pointCount + 260];
int logsize(int i) { return 32 - __builtin_clz(unsigned(abs(i)) + 1); }
int flat(int v, int n) {
  int low = 0, high = n - 1;
  while (low < high) {
    int mid = (low + high) >> 1;
    if (rc.bit(v <= mid, 65536 * (mid - low + 1) / (high - low + 1)))
      high = mid;
    else
      low = mid + 1;
  }
  return low;
}
U hashit(U x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  return x * 0x9e3779b9u;
}
struct Node {
  uint16_t x[2];
};
Node counts[1 << 22];
int symbol(int v, int lim, U base, const U *ctx) {
  int ans = 1;
  while (ans < lim) {
    U pr = 32768;
    Node *nodes[32];
    int size = 0;
    for (int ci = 0; ci < 5; ci++) {
      U q = ctx[ci];
      auto &nd = counts[hashit((base * 20183 + ans) * 510391 + q) >> 10];
      nodes[size++] = &nd;
      int x = nd.x[0], y = nd.x[1];
      if (x + y) {
        int weight = (x * y == 0) ? 2 : 10;
        pr = (65536 * y + weight * pr) / (x + y + weight);
      }
    }
    int bit = rc.bit((v & (lim >> 1)) != 0, pr);
    for (int j = 0; j < size; j++) {
      auto &a = *nodes[j];
      if (++a.x[bit] >= 500) {
        a.x[0] >>= 1;
        a.x[1] >>= 1;
      }
    }
    ans = ans * 2 + bit;
    v *= 2;
  }
  return ans - lim;
}
int ln[4097], sig[8193], weights[4096][32];
// Approximate log and sigmoid on a fixed grid.
void initlog() {
  int64_t v = 1 << 24;
  for (int i = 0; i <= 4096; i++) {
    sig[4096 + i] = int((int64_t(65536) << 24) / ((1 << 24) + v));
    sig[4096 - i] = 65536 - sig[4096 + i];
    v = v * 65281 / 65536;
  }
  for (int i = 0; i <= 4096; i++) {
    int64_t val = (4 * i + 1) * 65536;
    while (val > 65536) {
      val = val * 65281 / 65536;
      ln[i]++;
    }
  }
}
// Mix statistics from up to 40 preceding symbols.
int stateSymbol(int v, const U *ctx) {
  int out = 1;
  while (out < 64) {
    int keys[] = {1, 2 + out, 100 + int(ctx[1] % 100), 200 + int(ctx[2] % 300),
                  500 + int(hashit(ctx[3]) % 3500)};
    Node *ptr[16];
    int ft[32];
    int64_t score = 0;
    int m = 14;
    for (int j = 0; j < m; j++) {
      Node *q = ptr[j] = counts + (hashit(ctx[j] * 19789 + out) >> 10);
      int x = q->x[0], y = q->x[1];
      ft[j] = ln[y] - ln[x];
      ft[j + m] = x && y ? 0 : ft[j];
    }
    for (int key : keys)
      for (int i = 0; i < 2 * m; i++)
        score += ft[i] * weights[key][i];
    int p = sig[4096 + clamp(int(score / 4096), -4096, 4096)];
    int bit = rc.bit(v & 32 ? 1 : 0, p), err = (bit * 65536 - p) / 16;
    for (int key : keys)
      for (int i = 0; i < 2 * m; i++) {
        int &w = weights[key][i];
        w = clamp(w + ft[i] * err / 120000, -9000, 9000);
      }
    for (int j = 0; j < m; j++) {
      auto &q = *ptr[j];
      if (++q.x[bit] >= 4096) {
        q.x[0] /= 2;
        q.x[1] /= 2;
      }
    }
    out = out * 2 + bit;
    v *= 2;
  }
  return out - 64;
}

void shape() {
  initlog();
  U h[14];
  int lengths[] = {0, 1, 2, 3, 4, 5, 6, 7, 9, 11, 14, 19, 25, 40};
  for (int i = 0; i < pointCount; i++) {
    U v = 0;
    int k = 0;
    for (int j = 0; j <= 40; j++) {
      if (lengths[k] == j)
        h[k++] = v * 37u + j;
      v = v * 59u + (j < i ? symbols[i - j - 1] + 1 : 0);
    }
    symbols[i] = stateSymbol(points[i].sym + 18 * (points[i].tag == 1   ? 1
                                                   : points[i].tag == 3 ? 2
                                                                        : 0),
                             h);
    points[i].sym = symbols[i] % 18;
    points[i].tag = symbols[i] / 18;
    if (points[i].tag == 2)
      points[i].tag = 3;
    if (i == 0 || points[i].tag == 3)
      glyphBegin[i] = i;
    else
      glyphBegin[i] = glyphBegin[i - 1];
    if (!i || points[i].tag)
      contourBegin[i] = i;
    else
      contourBegin[i] = contourBegin[i - 1];
  }
  for (int i = pointCount - 1; i >= 0; i--) {
    points[i].end = i == pointCount - 1 || points[i + 1].tag;
    points[i].last =
        i == pointCount - 1 || (points[i].end ? points[i + 1].tag == 3 : points[i + 1].last);
    contourEnd[i] = points[i].end ? i : contourEnd[i + 1];
    for (int a = 0; a < 2; a++)
      last[i][a] = points[i].end ? points[contourBegin[i]].dir(a) == 0
                                 : last[i + 1][a] && points[i + 1].dir(a) == 0;
  }
}

int head[1 << 19], link[pointCount];
// The last 512 runs with the same five leading symbols are candidates.
// Transmit the length first, then a rank among runs matching that length.
void matches() {
  int end = 0, prev = 0;
  for (int i = 0; i < pointCount; i++) {
    U id = 0;
    for (int j = 0; j < 5; j++)
      id = id * 59 + symbols[i + j] + 1;
    int &bucket = head[hashit(id) >> 13];
    if (i >= end) {
      int n = 0, idx[512], lens[512], nidx = 0, maxlen = 0;
      for (int q = bucket; q && nidx < 512; q = link[q - 1]) {
        int k = q - 1, m = 0;
        while (m < 250 && i + m < pointCount && symbols[i + m] == symbols[k + m])
          m++;
        if (m >= 5) {
          idx[nidx] = k;
          lens[nidx++] = m;
          maxlen = max(maxlen, m);
        }
      }
      if (!reading && sourcePoint[i] >= 0) {
        n = 1;
        while (n < 250 && i + n < pointCount && sourcePoint[i + n] == sourcePoint[i] + n)
          ++n;
      }
      if (maxlen >= 5) {
        U ctx[] = {0, 1u + (prev > 0), 10u + U(logsize(maxlen)), 200u + U(min(maxlen, 40)),
                   1000 + U(min(maxlen, 40) * 2 + int(prev > 0))};
        n = symbol(n ? n - 4 : 0, 256, 2, ctx);
        if (n)
          n += 4;
      }
      if (n) {
        int count = 0;
        for (int j = 0; j < nidx; j++)
          if (lens[j] >= n)
            idx[count++] = idx[j];
        assert(count && i + n <= pointCount);
        int rank = 0;
        if (!reading) {
          while (rank < count && idx[rank] != sourcePoint[i])
            ++rank;
          assert(rank < count);
        }
        rank = flat(rank, count);
        for (int j = 0; j < n; j++)
          sourcePoint[i + j] = idx[rank] + j;
      } else
        sourcePoint[i] = -1;
      prev = n;
      end = i + n;
    }
    link[i] = bucket;
    bucket = i + 1;
  }
}
using L = int64_t;
constexpr int E = 56;
struct W {
  int w[E];
} model[1 << 15];
int phase[1 << 13][16];
int bin(int x) { return ((U(x) * 1000 + 1024) & 2047) >> 8; }
int ongrid(int x) { return ((U(x) * 1000 + 500) & 2047) < 1000; }
int lookup[4097];
struct Kernel {
  int j, v, s;
  int cdf(int x) const {
    int u = 2 * (x - v) - 1;
    return 32768 + (u * 32768) / (abs(u) + s);
  }
  int weight;
};
// Learn a mixture of point masses and heavy-tailed distributions from
// the points reconstructed so far. All updates use integer arithmetic.
struct Estimate {
  Kernel k[1024];
  int nk = 0;
  int n[E] = {};
  W *ws[32];
  int nw = 0;
  int *grid[16];
  int ng = 0;
  void ctx(U u) {
    ws[nw] = model + (hashit(u + 1 + nw * 100000) >> 17);
    ++nw;
  }
  void gctx(U u) {
    grid[ng] = phase[hashit(u + 1 + ng * 100000) >> 19];
    ++ng;
  }
  void add(int j, int v, int s = 0) {
    assert(nk < 1024);
    k[nk++] = {j, v, s, 0};
    n[j]++;
  }
  L cdf(int x) {
    L total = 0;
    for (int j = 0; j < nk; j++)
      total += L(k[j].weight) * k[j].cdf(x);
    return total;
  }
  int run(int val, int low, int high, int pre) {
    assert(reading || (low <= val && high >= val));
    assert(low <= high);
    if (low == high)
      return low;
    int w[E] = {};
    for (int j = 0; j < nw; j++)
      for (int e = 0; e < E; e++)
        w[e] += ws[j]->w[e];
    int highw = -1000000;
    for (int e = 0; e < E; e++)
      if (n[e])
        highw = max(highw, w[e]);
    for (int e = 0; e < E; e++)
      if (n[e])
        w[e] = max(1, lookup[min(4096, highw - w[e])] / n[e]);
    for (int j = 0; j < nk; j++)
      k[j].weight = w[k[j].j];
    int a = low, b = high + 1;
    L l = cdf(a), h = cdf(b), den = h - l;
    assert(den > 0);
    while (b - a > 9) {
      int mid = a + (b - a) / 2;
      L m = cdf(mid);
      if (rc.bit(val < mid, (m - l) * 65536 / max<L>(1, h - l))) {
        h = m;
        b = mid;
      } else {
        l = m;
        a = mid;
      }
    }
    // Reweight the last few coordinates by their phase relative to the 1000-unit grid.
    int z = a, len = b - a;
    int g[16] = {};
    for (int j = 0; j < ng; j++)
      for (int k = 0; k < 16; k++)
        g[k] += grid[j][k];
    L cum[10] = {};
    L initial[10] = {l};
    int scores[9] = {};
    int maximum = -1000000;
    for (int i = 0; i < len; i++) {
      scores[i] = g[bin(a + i)] + g[8 + bin(a + i - pre)];
      maximum = max(maximum, scores[i]);
      initial[i + 1] = cdf(a + i + 1);
    }
    for (int i = 0; i < len; i++) {
      int coeff = max(1, lookup[min(4096, maximum - scores[i])] >> 12);
      cum[i + 1] = cum[i] + max<L>(1, ((initial[i + 1] - initial[i]) * coeff) >> 9);
    }
    while (b - a > 1) {
      int mid = a + (b - a) / 2;
      if (rc.bit(val < mid, (cum[mid - z] - cum[a - z]) * 65536 / (cum[b - z] - cum[a - z])))
        b = mid;
      else
        a = mid;
    }
    for (int sh = 0; sh < 2; sh++) {
      L observed[8] = {};
      for (int i = 0; i < len; i++)
        observed[bin(z + i - pre * sh)] += cum[i + 1] - cum[i];
      for (int t = 0; t < 8; t++)
        if (observed[t]) {
          int diff = 256 * (t == bin(a - pre * sh)) - int(observed[t] * 256 / cum[len]);
          for (int j = 0; j < ng; j++) {
            int &w = grid[j][8 * sh + t];
            w = clamp(w + diff / 48, -1500, 1500);
          }
        }
    }
    L prior[E] = {}, post[E] = {}, mass = 0;
    for (int j = 0; j < nk; j++) {
      auto &t = k[j];
      L v = L(t.weight) * (t.cdf(a + 1) - t.cdf(a));
      post[t.j] += v;
      mass += v;
      prior[t.j] += L(t.weight) * (t.cdf(high + 1) - t.cdf(low));
    }
    for (int e = 0; e < E; e++)
      if (n[e]) {
        int change = (post[e] * 4096 / max<L>(1, mass) - prior[e] * 4096 / den) / 87;
        for (int j = 0; j < nw; j++)
          ws[j]->w[e] = clamp(ws[j]->w[e] + change, -1250, 1250);
      }
    return a;
  }
};
void coords() {
  lookup[0] = 1 << 22;
  for (int i = 1; i <= 4096; i++)
    lookup[i] = int(L(lookup[i - 1]) * 65281 / 65536);
  int grid[2] = {}, seen[2] = {};

  int start = 0;
  int prev[2] = {};
  for (int i = 0; i < pointCount; i++) {
    if (points[i].tag == 3)
      grid[0] = grid[1] = seen[0] = seen[1] = 0;
    int j = sourcePoint[i];
    bool matched = j >= 0;
    if (!i || j < 0 || sourcePoint[i - 1] != j - 1 || j == 0)
      start = i;
    for (int a = 0; a < 2; a++) {
      auto val = [&](int t) { return int(points[t].xy[a]); };
      bool isStart = i == contourBegin[i];
      int sg = points[i].dir(a);
      int pre = isStart ? 0 : val(i - 1);
      int x = val(i);
      if (!isStart && (!sg || last[i][a]))
        x = !sg ? pre : val(contourBegin[i]);
      else {
        int mode = isStart                                          ? 0
                   : !points[i].dir(1 - a)                          ? 1
                   : (points[i].sym >= 9 && points[i - 1].sym >= 9) ? 2
                   : points[i].sym >= 9                             ? 3
                                                                    : 4;
        int channel = mode + matched * 5;
        int l = a ? -246 : 0, h = a ? 1802 : 2048;
        if (!isStart) {
          if (sg > 0)
            l = pre + 1;
          else
            h = pre - 1;
        }
        int dx = matched ? displacement[j][a] : 0, v = matched ? val(j) : 0, pred = pre + dx;
        Estimate m;
        int len = i - start;
        int t = channel * 2 + a;
        m.ctx(0);
        m.ctx(t);
        m.ctx(channel);
        m.ctx(t * 16 + min(15, len));
        m.ctx(t * 16 + logsize(dx));
        m.ctx(t * 16 + min(15, abs(dx) / 32));
        m.ctx(t * 16 + min(15, i - contourBegin[i]));
        m.ctx(t * 16 + min(15, contourEnd[i] - i));
        m.ctx(t * 128 + min(127, contourEnd[i] - contourBegin[i]));
        m.ctx(t * 64 + points[i].sym);
        m.ctx(t * 64 + min(63, i - glyphBegin[i]));
        m.ctx(t * 2048 + points[i].sym * 32 + points[i + 1].sym);
        // Predict from stroke widths, margins and alignments within the glyph.
        m.add(0, 950, 4096);
        m.add(1, pre + sg * 135, 24);
        m.add(2, pre + sg * 150, 90);
        m.add(3, pre + sg * 330, 460);
        m.add(4, pre + sg * 52, 130);
        m.add(5, pre + sg * 4, 16);
        m.add(6, a ? -194 : 51, 4);
        m.add(6, a ? 1751 : 1997, 4);
        m.add(7, a ? -130 : 145, 120);
        m.add(7, a ? 1660 : 1880, 120);
        if (!isStart) {
          int startv = val(contourBegin[i]);
          m.add(8, startv);
          m.add(9, startv - sg * 135, 40);
          m.add(9, startv + sg * 135, 40);
          m.add(10, startv, 250);
        }
        for (int r = i - 1; r >= glyphBegin[i]; r--) {
          if (r > contourBegin[r] && !displacement[r][a])
            continue;
          int u = val(r), step = abs(displacement[r][a]);
          if (u >= l && u <= h)
            m.add(r >= contourBegin[i] ? 11 : 12, u);
          if (!isStart && step > 0)
            m.add(13, pre + sg * step);
          if (r == contourBegin[r] || r >= i - 12) {
            m.add(14, u + 135, 30);
            m.add(14, u - 135, 30);
          }
        }
        // Continue the tangent through an on-curve point.
        if (a && i >= contourBegin[i] + 2 && mode == 4 && points[i - 2].sym < 9 &&
            displacement[i - 1][0]) {
          int px = displacement[i - 1][0], py = displacement[i - 1][1], x = displacement[i][0];
          int dy = py * x / px;
          if (abs(dy) < 2300) {
            int radius = 1 + 2 * (abs(py) + abs(x)) / abs(px);
            m.add(43, pre + dy, radius);
            m.add(44, pre + dy, 2 * radius + 4);
          }
        }
        if (matched) {
          if (a && !isStart && displacement[i][0] && abs(displacement[j][0]) > 2 &&
              abs(displacement[i][0]) < abs(displacement[j][0]) * 3) {
            int v = pre + dx * displacement[i][0] / displacement[j][0];
            m.add(45, v, max(2, abs(dx) / 10));
            m.add(46, v, max(6, abs(dx) / 3));
          }
          // Estimate the scale from previously decoded steps.
          int64_t num = 0, den = 0;
          for (int r = i - 1; r >= max(start, contourBegin[i]) + 1; r--) {
            int u = abs(displacement[j + r - i][a]), t = abs(displacement[r][a]);
            num += u * t;
            den += u * u;
          }
          if (den && num < den * 4 && !isStart) {
            int est = pre + dx * num / den;
            m.add(47, est, 3);
            m.add(48, est, 16);
            m.add(49, est, 56);
          }
          if (i > contourBegin[i] + 1) {
            m.add(50, pre + sg * abs(displacement[i - 1][a]),
                  max(9, abs(displacement[i - 1][a]) / 2));
          }

          int near = 5000, kbest = -1;
          int neard = 5000, kstep = -1;
          for (int r = i - 1; r >= max(start, glyphBegin[i]); r--) {
            int q = j + r - i;
            if (abs(v - val(q)) < near) {
              near = abs(v - val(q));
              kbest = r;
            }
            if (displacement[q][a] && abs(abs(dx) - abs(displacement[q][a])) < neard) {
              neard = abs(abs(dx) - abs(displacement[q][a]));
              kstep = r;
            }
            if (!near)
              break;
          }
          m.ctx(t * 16 + logsize(near));
          m.ctx(t * 16 + logsize(neard));
          m.ctx(t * 16 + (len ? logsize(prev[a]) : 15));
          m.ctx(t * 16 + logsize(pred - v));
          m.ctx(t * 16 + logsize(val(j) - (isStart ? 0 : val(j - 1))));
          m.ctx(t * 16 +
                ((a && points[i].dir(0)) ? logsize(displacement[i][0] - displacement[j][0]) : 15));
          for (int r = 0; r < 6; r++)
            m.add(15 + r, pred, (int[]){0, 3, 9, 23, 65, 285}[r]);
          for (int r = 0; r < 5; r++)
            m.add(21 + r, v, (int[]){0, 3, 12, 48, 185}[r]);
          if (kbest >= 0) {
            int q = j + kbest - i, est = val(kbest) + v - val(q);
            for (int r = 0; r < 5; r++)
              m.add(26 + r, est, (int[]){0, 2, 6, 21, 70}[r]);
            m.ctx(t * 16 + logsize(est - pred));
            m.ctx(t * 16 + logsize(est - v));
          } else {
            m.ctx(5000);
            m.ctx(5000);
          }
          if (kstep >= 0) {
            int delta = sg * (abs(displacement[kstep][a]) - abs(displacement[j + kstep - i][a]));
            m.add(31, pred + delta);
            m.add(32, pred + delta, 3);
            m.add(33, pred + delta, 14);
          }
          if (len) {
            int e0 = val(start) - val(j - len);
            for (int r = 0; r < 4; r++)
              m.add(34 + r, v + e0, (int[]){0, 3, 14, 62}[r]);
            int before = pre - (isStart ? 0 : val(j - 1));
            m.add(38, pred - prev[a], 3);
            m.add(39, pred - prev[a], 12);
            m.add(40, pred - (before - e0) / 2, 10);
            m.add(41, pred + prev[a], 10);
            m.add(42, pred + prev[a], 3);
          }
        }

        m.gctx(a);
        m.gctx(mode * 2 + a);
        m.gctx(mode * 4 + a * 2 + ongrid(pre));
        m.gctx(a * 40 + points[i].sym);
        m.gctx(t * 40 + points[i].sym);
        m.gctx(mode * 50 + a * 20 + grid[a] * 12 / (seen[a] + 1));
        m.gctx(t * 32 + ongrid(pre) * 2 + ongrid(v) * 4 + ongrid(pred));
        m.gctx(t * 32 + bin(v));
        m.gctx(t * 32 + bin(pred));
        m.gctx(t * 256 + contourEnd[i] - contourBegin[i]);
        x = m.run(x, l, h, pre);
        grid[a] += ongrid(x);
        seen[a]++;

        prev[a] = x - pred;
      }
      if (!reading)
        assert(x == val(i));
      points[i].xy[a] = x;
      displacement[i][a] = x - pre;
    }
  }
}
