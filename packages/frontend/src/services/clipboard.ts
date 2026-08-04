export async function copyText(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
    return
  } catch {
    const clipboardInput = document.createElement('textarea')
    clipboardInput.value = value
    clipboardInput.setAttribute('readonly', '')
    clipboardInput.style.position = 'fixed'
    clipboardInput.style.opacity = '0'
    document.body.appendChild(clipboardInput)
    clipboardInput.select()
    document.execCommand('copy')
    clipboardInput.remove()
  }
}
