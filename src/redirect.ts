import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge'

// 仅传递 MSAL 响应。此页不加载 Vue，也不输出授权参数或异常详情。
broadcastResponseToMainFrame().catch(() => {
  document.getElementById('status')!.textContent = '无法完成授权，请关闭此窗口，在查询页重试。'
})
