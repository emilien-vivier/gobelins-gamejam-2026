// Colour sets from exploration/grass. Values are sRGB hex, used as painted (see GrassField).
export const PALETTES = {
    meadow: { deep: '#3f5227', mid: '#6f8436', light: '#a4ad49', tip: '#cdc968', soil: '#6e5a38', petal: '#eef0f2' },
    spring: { deep: '#335a30', mid: '#5c8f3c', light: '#93bb4c', tip: '#d2dc76', soil: '#6a5236', petal: '#ffe3ea' },
    golden: { deep: '#6a5424', mid: '#a58a34', light: '#cfae48', tip: '#ecd27a', soil: '#7a5a36', petal: '#fff3d6' },
    autumn: { deep: '#58331f', mid: '#94522a', light: '#bd7c34', tip: '#e0ad55', soil: '#5c4030', petal: '#f3e2c8' },
    dusk: { deep: '#243c3c', mid: '#3f6458', light: '#648a68', tip: '#9fb58a', soil: '#463c38', petal: '#cfd6ff' },
}

export type PaletteName = keyof typeof PALETTES
export type Palette = (typeof PALETTES)[PaletteName]
