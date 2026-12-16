/** v7 §3：选中文本时唯一允许的浮动 AI 小工具条，仅两项（AI 润色 / 解释），无按钮矩阵 */
interface Props { x: number; y: number; onPolish: () => void; onExplain: () => void }

export default function SelectionToolbar({ x, y, onPolish, onExplain }: Props) {
  return (
    <div className="ed-sel-toolbar" style={{ left: x, top: y }} onMouseDown={(e) => e.preventDefault()} role="toolbar" aria-label="选中文本工具">
      <button onClick={onPolish}>✨ AI 润色</button>
      <span className="ed-sel-sep" />
      <button onClick={onExplain}>解释</button>
    </div>
  );
}
