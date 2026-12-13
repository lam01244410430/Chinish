# Chinish · Panda & ink

An original panda with a red scarf and calligraphy brush. The scarf uses the
same brand red as the app, and the self-contained artwork uses warm white and
ink outlines to stay visible on both app themes. Avatars reuse the face and
scarf with their own accessories; artwork and selection are available offline.

| Reference | License | Use |
| --- | --- | --- |
| [Tabler Icons](https://github.com/tabler/tabler-icons/blob/main/LICENSE) | MIT | The bundled `external-link.svg` replaces the old arrow for links that open in the browser. See `tabler-LICENSE.txt`. |
| [Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) | ISC (some inherited Feather icons have their own MIT notice) | Considered for UI icons; nothing bundled. |
| [Fluent Emoji](https://github.com/microsoft/fluentui-emoji/blob/main/LICENSE) | MIT | Reference for readable shapes and expressive faces; no artwork copied. |
| [OpenMoji](https://github.com/hfg-gmuend/openmoji/blob/master/LICENSE.txt) | CC BY-SA 4.0 | Compared for outline clarity; no artwork copied or bundled. |
| [DiceBear Bottts](https://www.dicebear.com/styles/bottts/) | CC BY 4.0 for this style | Reference for variation through accessories; no artwork, service, or runtime dependency used. |

To regenerate the original SVGs and native icon assets, run
`python scripts/build-mobile-brand.py` from the repository root with CairoSVG
installed. Pass `--sheet path.png` to export the art contact sheet.
