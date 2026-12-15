import type { MetadataRoute } from "next"

/** Lets phones and computers install the site as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Radomski Photos",
    short_name: "Radomski",
    description: "The Radomski family photo blog.",
    id: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#fafafa",
    theme_color: "#ffffff",
    icons: [192, 512].flatMap((size) =>
      (["any", "maskable"] as const).map((purpose) => ({
        src: `/app-icon-${size}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
        purpose,
      }))
    ),
  }
}
