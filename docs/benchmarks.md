# Loopback benchmark

The [Go probe](../apps/game-server/load_test.go) starts the HTTP server with a temporary SQLite database. It opens two real WebSocket connections per room. Both clients send READY, wait for the countdown and read ticks 0 through 100. A missing or out-of-order tick fails the run.

## Results

One run on a Core i9-12900K, Windows amd64 and Go 1.22.12. Each row covers 10 seconds of gameplay after the countdown. The two clients move straight ahead without steering or boosting.

| Rooms | Sockets | Intervals | Mean | p95 | p99 | Payload per client | Heap per room |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2 | 200 | 100.04 ms | 109.04 ms | 112.78 ms | 5.71 KiB/s | 130.6 KiB |
| 25 | 50 | 5,000 | 100.06 ms | 110.49 ms | 112.86 ms | 5.73 KiB/s | 124.4 KiB |
| 100 | 200 | 20,000 | 100.00 ms | 106.95 ms | 111.56 ms | 5.72 KiB/s | 122.8 KiB |

Intervals measure client receipt of consecutive snapshots on loopback. They include scheduling and message handling. The 100 ms target comes from the 10 Hz simulation. Small differences between runs are expected.

Payload counts downstream JSON bytes, excluding transport headers. Heap is the change in live Go heap after garbage collection divided by room count. The process includes server and test clients, socket buffers in Go, recorded frames and measurement data. Kernel buffers and Python are excluded. The short run omits match-end persistence, bots, long snakes and WAN latency. It establishes no production capacity limit.

## Replay compression

The [bundled recording](../apps/web/public/sample.json) contains 600 frames. Re-encoding the replay without its separately stored analytics took 589,393 bytes of compact JSON and 30,790 bytes with gzip at BestSpeed, a 94.8% reduction. This is one sample. SQLite also stores match summaries, analytics, indexes and page metadata. The replay endpoint returns decoded JSON.

## Reproduce

From the repository root on Linux or macOS with Go 1.22 or later installed, run

```sh
ARENA_LOAD=1 go -C apps/game-server test -v -count=1 -run 'TestRoomLoad|TestSampleCompression' .
```

On PowerShell, run

```powershell
$env:ARENA_LOAD = '1'
go -C apps/game-server test -v -count=1 -run 'TestRoomLoad|TestSampleCompression' .
Remove-Item Env:ARENA_LOAD
```

Run on an idle machine for comparisons. Record OS, Go version and CPU. The opt-in workload takes about 40 seconds. CI runs the sample check and skips the load probe.
