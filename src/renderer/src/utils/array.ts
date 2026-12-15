/**
 * 按元素顺序严格比较两个字符串数组是否完全一致，避免使用字符串拼接判脏时因分隔符产生的误判。
 */
export function areStringArraysEqual(
  left: readonly string[],
  right: readonly string[]
): boolean {
  if (left.length !== right.length) {
    return false
  }
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) {
      return false
    }
  }
  return true
}
