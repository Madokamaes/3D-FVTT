# 3DFVTT 2.1.1 · Combat / 战斗

## 中文

1. 从[安装指南](install.md)的清单安装并启用模组。开发基准为 Foundry 13.351 和 dnd5e 5.2.5。直接使用自己世界的角色和场景，无需运行示例、导入预设或配置 AI 服务。升级已有世界前请备份。
2. 主 GM 打开场景和三维棋盘，在遭遇栏加入双方棋子并开始遭遇战。使用原生 NPC 卡，设置友方与敌对阵营，确认武器已装备、攻击活动可用。先攻默认补掷缺失值。保持棋盘在前台，解除游戏暂停。
3. 玩家在自己的回合控制棋子，通过三维操作栏选择武器，悬停查看攻击信息，单击目标发起攻击。也可以选择支持的法术并指定目标或范围。默认自动应用伤害，普通弹药默认无限。需要 GM 确认时可调整「单击普攻」「法术结算」。
4. 默认托管双方可见、未被玩家拥有的友方和敌对 NPC。中立、隐藏、秘密、已被击败或身份不明确的参战者不自动接手。环境行人没有角色卡，不能参战。托管会实际移动、消耗动作与资源、结算伤害和结束回合。可用「暂停」「全部接管」，也可以单独接管。暂停不会撤销已经提交的结算。
5. 在配置设置中搜索「三维战斗」。默认智能为 5 档「谋略」，使用本地候选评分和有限前瞻。可降档、按个体指定，或将托管改为仅敌对或关闭。允许托管 NPC 自动使用支持的反应，明确设为放弃的反应除外。玩家反应由玩家决定。命中预览默认显示概率，想隐藏防御信息可选严格模式。

基础攻击与 AI 不要求 Midi QOL。立体模板遮挡和飞行需要匹配的 Levels 与 Wall Height，详见[依赖说明](install.md)。部分能力会识别已安装的资料包和原生活动，安装包不含规则书、付费卡包或战役数据。自定义宏、未识别的活动和不确定的结算请用原生角色卡或由 GM 核对。不要让两个工作流重复扣血。托管暂停时先检查主 GM、当前回合、可见性、行动能力和待确认的资源，再决定是否继续。

## English

1. [Install](install.en.md) the module in Foundry v13 with dnd5e 5.x. The development baseline is 13.351 and 5.2.5. Back up an existing world before upgrading. Use your own scenes and actors. No example script, encounter import or hosted AI service is required.
2. As active GM, open the 3D board. Add friendly and hostile tokens with equipped weapons and valid attack activities to a native encounter. Start combat, unpause the game and keep the board in the foreground. Missing initiative values roll by default.
3. On your turn, control your token, choose a weapon in the 3D bar, hover for a preview and click a target. Select a supported spell to aim at a target or area. Damage applies automatically. Ordinary ammunition is unlimited by default.
4. Visible friendly and hostile NPCs without player owners act automatically at rank 5. They can move, spend resources and reactions, deal damage and end turns. The GM can pause (暂停), take over all (全部接管) or manage individuals. Submitted actions still resolve. Hidden, secret, neutral and defeated tokens and ambient pedestrians are excluded.
5. Search settings for 三维战斗. Change 默认自动托管 NPC to hostile only or off, lower 统一 NPC 战术智能 or choose individual ranks. A strict preview option hides hit probabilities. Player reactions remain under player control.

Basic attacks and AI run without Midi QOL. For vertical targeting and flight see [optional modules](install.en.md#optional-modules). Some abilities depend on matching activities from content you already own. No commercial rules content, character packs or private world data is included. Use the original sheet for unsupported or scripted activities. Check pending rolls and resources before resuming a paused turn. Avoid applying damage twice through different automation modules.
