FROM python:3.11-slim-trixie@sha256:460ebf263e489b10d56154d7e3f4380623a3dbbb28c1c71d49a0a9766864801d AS base

FROM base AS build
WORKDIR /build
COPY requirements.txt .github/ci/requirements.lock .github/ci/build-requirements.txt ./
# Keep the scorer on the versions used by contributors. Only the CI files
# select Linux x86-64 wheel hashes and a source distribution for Pillow.
RUN cut -d' ' -f1 requirements.lock | diff -u requirements.txt -
RUN apt-get update && apt-get install -y --no-install-recommends g++ make xz-utils zlib1g-dev
RUN python -m pip install --only-binary=:all: --require-hashes -r build-requirements.txt

# Pillow 13.0.0 wheels include FreeType 2.14.3. Link the updated release
# statically. fontTools already converts WOFF2 to SFNT before rendering.
ADD --checksum=sha256:93cd47eb719c325107f2d3cf087d06299e944c3b48a40b55537302304dea1dd5 \
    https://download-mirror.savannah.gnu.org/releases/freetype/freetype-2.15.0.tar.xz freetype.tar.xz
RUN tar -xf freetype.tar.xz && cd freetype-2.15.0 \
    && ./configure --disable-shared --enable-static --with-pic \
        --without-zlib --without-png --without-harfbuzz --without-bzip2 --without-brotli \
    && make -j2 && make install
RUN MAX_CONCURRENCY=2 python -m pip install --prefix=/scorer --no-build-isolation \
    --require-hashes --only-binary=:all: --no-binary=Pillow -r requirements.lock

# Only the trusted simulator is compiled. Submitted Flash images are data.
COPY tools/thumb.c ./
RUN mkdir -p /scorer/libexec && cc -std=c11 -O2 thumb.c -o /scorer/libexec/font-golf-thumb

FROM base
COPY --from=build /scorer/ /usr/local/
WORKDIR /work
ENV PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1
RUN python -c "from PIL import features; print('FreeType', features.version('freetype2')); assert features.version('freetype2') == '2.15.0'"
USER 65534:65534
