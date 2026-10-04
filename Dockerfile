FROM python:3.12-slim AS builder
RUN apt-get update && apt-get install -y --no-install-recommends cmake g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY CMakeLists.txt ./
COPY core core
RUN cmake -S . -B build -DBUILD_TESTING=OFF -DCMAKE_BUILD_TYPE=Release && cmake --build build --parallel
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=builder /app/build/libmaze_core.so build/libmaze_core.so
COPY server server
COPY web web
RUN useradd --create-home rift && mkdir data && chown rift:rift data
USER rift
EXPOSE 8765
CMD ["python", "-m", "server.app", "--host", "0.0.0.0"]
