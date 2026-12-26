export function download(data: BlobPart, type: string, name: string, extension: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'talia'}.${extension}`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
