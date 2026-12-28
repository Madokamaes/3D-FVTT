# Tactical AI · 战术 AI

An archer has a clear shot at a raider. Should the archer aim at a medic behind cover instead? Run three variations of the same four-unit encounter to see when the answer changes.

From the repository root, use Node.js 22.12 or later. The example runs offline with no dependencies.

```sh
node examples/tactical-ai/demo.mjs
```

| Medic HP | Cover bonus | Chosen target | Reason |
| ---: | ---: | --- | --- |
| 24 | 0 | Medic | Both shots deal the same expected damage. The medic can undo the team's progress. |
| 24 | 5 | Raider | The covered medic is harder to hit. |
| 10 | 5 | Medic | A single hit can now take the medic out of the fight. |

The archer acts first, then the raider, an allied scout and the medic. Each candidate starts with its expected immediate damage. Tactical scoring considers pressure, follow-up attacks, initiative and healing. The last pass simulates replies over three rounds, using the same 48 sample indices for each shortlisted action. The scores rank actions within one decision. They are not win probabilities.

- [demo.mjs](demo.mjs) builds a synthetic observation, two legal options and their damage distributions. Change the three calls at the bottom to explore other HP and cover values.
- [combat-turn-plan.js](combat-turn-plan.js) estimates which enemy can act next and how much each action changes that threat.
- [combat-weights.js](combat-weights.js) and [weights.json](weights.json) define 20 scoring corrections. This small encounter exercises a subset of them.
- [combat-horizon.js](combat-horizon.js) filters candidates and compares completed batches. This standalone adaptation accepts precompiled plans from the caller.
- [combat-horizon-sim.js](combat-horizon-sim.js) models movement, attacks, support and alternative replies. It has no access to a game world or future rolls.

The example is separate from the installable Foundry module. A live integration must derive legal actions from the current user's visible state and recheck permissions, costs and targets before executing a single action. Replan after the result is confirmed. Code is distributed under the repository's [MIT license](../../LICENSE).

## 中文说明

弓手面前有两个目标。一个是没有掩护的突袭者，另一个是能救起同伴的医师。用 Node.js 22.12 或更新版本，在仓库根目录运行上面的命令即可离线查看结果，无需安装依赖。

行动顺序为弓手、突袭者、友方斥候、医师。医师有 24 点生命、没有掩护时，两个目标的即时预期伤害相同，弓手优先压制医师。医师获得 5 点掩护加值后，弓手转向突袭者。把医师生命降到 10 点，命中一次就能击倒，弓手又会优先攻击医师。

表格中的 immediate 是当前一击的预期有效伤害，tactical 是考虑先攻、队友跟进和敌人救援能力后的评分。每个入围方案使用相同的 48 组抽样序号推演三轮，forecast 表示推演中的平均净收益，final 用于比较本次决策的行动顺序。分值不能换算成胜率。可修改 demo.mjs 末尾的生命和掩护参数，观察选择如何变化。

这是独立算法示例，包含回合评分、20 项系数、候选筛选和多步推演。示例使用虚构单位，不连接 Foundry，也不会启用安装版中的 NPC 托管。接入实际游戏时，应只根据可见信息生成合法候选，执行前复核权限、目标和资源，每次确认行动结果后重新规划。
