# DROP-IT 更新日志

## 2026-11-30 · 卡片来源和分支关系更清晰

[源码更新 b2880dd](https://github.com/lalala625k-ops/DROP-IT/commit/b2880dd85d310b53667fa1a6724ccc6dfa673cde) · 未包含在 v0.1.1 安装包中。

- **一眼看出内容来自哪里。** 图片卡和链接卡统一为白底圆角样式。封面下方显示标题和作者，未识别到作者时显示来源网站。图片卡还会显示序号和总数。
- **点击父卡片，查看整条分支。** 下级卡片会逐层跳起，整条分支以同色系投影高亮。连线随卡片一起移动，去掉箭头，与卡片边缘保持固定间距。
- **取消选择更彻底。** 修复了取消选择后部分子卡片仍然高亮的问题。点击画布空白处或按 Esc，即可清除整条分支的高亮。

---

<a id="english"></a>

## 2026-11-30 · Clearer sources and branch relationships

[Source update b2880dd](https://github.com/lalala625k-ops/DROP-IT/commit/b2880dd85d310b53667fa1a6724ccc6dfa673cde) · Not included in the v0.1.1 installer.

- **See where a saved item came from.** Image and link cards now share a white layout with rounded corners. The title and author appear below the cover. When the author is unknown, the source website appears instead. Image cards also show their position and the total image count.
- **Follow a branch with one click.** Click a parent card to see its descendants bounce in sequence. Colored shadows highlight the branch. Lines follow the cards as they move, leaving a consistent gap at each end without arrowheads.
- **Clear the whole highlight.** Fixed a bug that left some descendants highlighted after deselection. Click an empty area of the canvas or press Esc to clear the entire branch.
