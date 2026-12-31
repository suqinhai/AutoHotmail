import { ElMessage } from 'element-plus'

export async function copyText(text: string, success: string) {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(success)
  } catch {
    ElMessage.error('复制失败，请允许访问剪贴板或手动选择复制。')
  }
}
