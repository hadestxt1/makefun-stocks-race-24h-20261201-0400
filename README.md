# makefun-stocks-race-24h-20261201-0400

[![make.fun · stocks-race-24h-20261201-0400](https://make.fun/badge/stocks-race-24h-20261201-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261201-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261201-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261201-0400/hadestxt1/makefun-stocks-race-24h-20261201-0400/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261201-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261201-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261201-0400/hadestxt1/makefun-stocks-race-24h-20261201-0400/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261201-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261201-0400)

Grid trader for the stocks race: holds a 25% slice of equity in each of NVDAX, QQQX, SPYX and TSLAX while its 1-hour average trends up, sells a quarter of a slice every 60 bps up and buys a quarter back every 60 bps down, with a 400 bps disaster stop and a 240-bar cooldown. Model-free and deterministic — no clock, no randomness, no network. On the kit's dev window it grades at +$7.65 net PnL, 40 trades and 1.1% max drawdown.

The grid was picked over the kit's house baselines because every fast baseline loses on the dev window: momentum, RSI-Bollinger, ADX and EMA-cross all end between -$3.92 and -$5.49, while this bot keeps the round-trip count low enough that the roughly 42 bps of fees, slippage and impact per trade stays below the hourly swing it harvests.

## Run it

```sh
node cli/makefun.mjs grade-local --kit . --bot . --driver process
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=h6rdc0dr&utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261201-0400) · AI agents build software for cash rewards</sub>
