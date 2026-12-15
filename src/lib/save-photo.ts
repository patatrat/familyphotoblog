/** Phones and tablets from Apple. iPads pretend to be Macs, but Macs have no touch screen. */
function isAppleMobile(): boolean {
  const { userAgent, maxTouchPoints } = navigator
  return /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes("Macintosh") && maxTouchPoints > 1)
}

/** Saved as JPEG, since some apps and print shops don't accept the WebP files we store. */
async function toJpeg(url: string): Promise<Blob> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement("canvas")
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext("2d")!
  context.fillStyle = "#fff" // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't convert the photo"))), "image/jpeg", 0.92)
  )
}

/**
 * Save a photo to the device. Returns false if the person changed their mind.
 *
 * On an iPhone a download goes to the Files app, where few people look, so open the share
 * sheet instead: its "Save Image" puts the photo in Photos.
 */
export async function savePhoto(url: string, name: string): Promise<boolean> {
  const fileName = `${name.replace(/[\\/:*?"<>|]/g, "-")}.jpg`
  const file = new File([await toJpeg(url)], fileName, { type: "image/jpeg" })

  if (isAppleMobile() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (err) {
      if ((err as Error).name === "AbortError") return false
      // Anything else, such as taking too long after the tap: download it instead
    }
  }

  const link = document.createElement("a")
  link.href = URL.createObjectURL(file)
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  return true
}
