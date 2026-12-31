const MAX_EDGE = 1280
const QUALITY = 0.85

export interface PreparedImage {
  imageBase64: string
  mimeType: 'image/jpeg'
  width: number
  height: number
  bytes: number
}

export async function prepareImage(file: Blob): Promise<PreparedImage> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('사진 파일을 선택해 주세요. 문서와 SVG는 사용할 수 없습니다.')
  }
  const url = URL.createObjectURL(file)
  const photo = new Image()
  try {
    photo.src = url
    await photo.decode()
    const scale = Math.min(1, MAX_EDGE / Math.max(photo.naturalWidth, photo.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error()
    // JPEG has no alpha channel. Composite transparent pixels onto white.
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/jpeg', QUALITY)
    const prefix = 'data:image/jpeg;base64,'
    if (!data.startsWith(prefix)) throw new Error()
    const imageBase64 = data.slice(prefix.length)
    const bytes = imageBase64.length * 3 / 4 - (imageBase64.match(/=+$/)?.[0].length ?? 0)
    return { imageBase64, mimeType: 'image/jpeg', width: canvas.width, height: canvas.height, bytes }
  } catch {
    throw new Error('사진을 읽을 수 없습니다. 손상 여부를 확인하거나 JPEG 또는 PNG로 다시 시도해 주세요.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
