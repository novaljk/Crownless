# 竞品调研 · 哪些决定值得玩家再回来做

[总目录](README.md) · 案头研究。核对作者仓库、实际公开页面、商店介绍和评价摘要。表中“引入”和“检查”是 Crownless 的设计判断。未将公开描述当作亲自通关体验。

## 网页增量的六个观察点

| 参照与可核对机制 | 引入本作 | 代价及检查 |
|---|---|---|
| Evolve 的技术条件会横跨运输、冶炼等领域，解锁还可出现新的管理对象。[科技原文](https://github.com/pmotschmann/Evolve/blob/master/src/tech.js) | 分队要把指挥知识、适任军官、真实编制合在一起。研究页直接说明还缺哪一位人 | 前置多时容易迷路。点目标只露最近两项可执行前置 |
| Evolve 有多种结束手段，收益组合随选择改变，岗位产出也受环境影响。[结算](https://github.com/pmotschmann/Evolve/blob/master/src/resets.js) · [岗位](https://github.com/pmotschmann/Evolve/blob/master/src/jobs.js) | 首卷可以留批注书、旧图或旧旗。第二卷可查旧解法、提早看到一处地名或更换印章 | 若地图成为唯一选择，检查开局寻路信息是否不足。纪念物不叠乘收益 |
| Trimps 在同屏组织食物、岗位、地图及跨轮保留项。[游戏页面](https://trimps.github.io/) | 同一行同时显示“在册、可用、在途”。离营全员抽走会让营地停课 | 签约前能否说出损失了哪一班课 |
| Kittens Game 提供队列、日志过滤、暂停和存档入口。[游戏页面](https://kittensgame.com/web/) | 计划与回看分开。回归先看哪些命令未执行 | 观察玩家能否定位被药材短缺卡住的班次 |
| Progress Knight 把生计支出、职业训练和生涯重开连在一起。[作者说明](https://github.com/ihtasham42/progress-knight#readme) | 职业由经历形成，失去队伍后可凭教学能力重新谋生 | 测试不杀敌能否成为分队教官 |
| A Dark Room 借人物的建议揭示手推车、住处及加工用途。[初始场景](https://github.com/doublespeakgames/adarkroom/blob/master/script/room.js) | 当玩家第一次凑够招募费，由受伤守卫介绍搭档。关闭消息后合同页仍有同一入口 | 测试无引导玩家能否找到第二人 |

## 商业作品与相邻品类

表内样本数为本轮 Steam 页面英文评价栏的抓取快照，缓存时点可能不同。它说明能查到多少公开评价，无法推算销量、月活或某一机制的留存贡献。

| 作品 · 英文评价样本 | 公开呈现的玩法 | 转译与舍弃成本 |
|---|---|---|
| [Melvor Idle](https://store.steampowered.com/app/1267910/Melvor_Idle/) · 8,720 | 多技能、仓储与离线进展 | 让狩猎同时解决训练和口粮。猎场容量限制单一最优解 |
| [Your Chronicle](https://store.steampowered.com/app/1546320/Your_Chronicle/) · 1,541 | 日常成长、离线补算、选择影响结局 | 战团目标可改，未完成承诺写进终章。多结局需说明存档是否继续 |
| [Battle Brothers](https://store.steampowered.com/app/365360/Battle_Brothers/) · 15,813 | 佣兵队在开放世界选择招募、装备、训练与合同 | 把战术判断前移到选路、保人和撤回。减少逐格操作后必须给出足够战损解释 |
| [Wartales](https://store.steampowered.com/app/1527950/Wartales/) · 13,986 | 招同伴、拿悬赏、探索遗迹 | 情报允许先卖给雇主或留给自家车队。没探索的玩家能租向导，保留时间取舍 |
| [Bannerlord](https://store.steampowered.com/app/261550/Mount__Blade_II_Bannerlord/) · 99,738 | 募兵、贸易、工艺与身份上升并存 | 把社会身份压缩为授权书，接受驻军职务会占下月班期。允许保持独立 |
| [Warsim](https://store.steampowered.com/app/659540/Warsim_The_Realm_of_Aslona/) · 1,876 | 文字治理、来访者、商贸与雇佣兵 | 合并普通请款，保留有姓名的冲突。一次会话只推一个最紧急的人物决定 |
| [Factorio](https://store.steampowered.com/app/427520/Factorio/) · 119,599 | 生产链和自动化系统逐步复杂化 | 铁溪缺粮会减少修材，进而影响榆木的租车供应。自动路线要有空载和缺货时的退路 |
| [RimWorld](https://store.steampowered.com/app/294100/RimWorld/) · 121,408 | 心理、环境、医疗和人际状态生成故事 | 同一份伤情生成补偿、接替和见证。压力期限制额外插曲 |
| [Dwarf Fortress](https://store.steampowered.com/app/975370/Dwarf_Fortress/) · 24,444 | 世界生成涉及文明、历史和个体 | 为旧桥保留修复者、驻守者和失约者。只追踪能影响订单或人物的历史 |

## 三个横向结论

**把稀缺资源做成有名字的人。** 一条自动生产线能容忍同规格替换，佣兵队却可能欠某个老兵一次救命之恩。让玩家在守粮、追俘、护送伤兵之间分配同一支骑队。若拿掉姓名后玩家仍毫无损失地用最低价替换所有人，关系设计就需要重做。

**让好生意也能消失。** 贸易缺口解决后，高价押粮会退场。给解决者一个来自旧雇主的低风险服务协议，避免玩家靠放任饥荒维持收入。对照两局的三十日利润和可用行动天数。

**让离线报告可追责。** 一份“赚了 40”看不出代理做得如何。把拒接理由、节省的危险暴露、搁置的请求和重新派遣放在同一张收据。测试时请玩家只看收据调整一条规则。

## 如何理解开源关注度

本轮 GitHub 页面分别约为 [Evolve 1.3k](https://github.com/pmotschmann/Evolve)、[A Dark Room 8.5k](https://github.com/doublespeakgames/adarkroom)、[Trimps 288](https://github.com/Trimps/Trimps.github.io)、[Progress Knight 184](https://github.com/ihtasham42/progress-knight)。对照商业样本时只用来判断仓库关注度。要检验本作的传播价值，给一组玩家可分享的战团年表，另一组提供同等篇幅的数字战报，记录主动保存及能否讲清一个选择的后果。没有样本前保留两种导出形式。
