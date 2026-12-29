export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function toBlob(dataUrl: string): Blob {
  const [header = '', data = ''] = dataUrl.split(',')
  const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0))
  return new Blob([bytes], { type: header.slice('data:'.length, header.indexOf(';')) })
}
