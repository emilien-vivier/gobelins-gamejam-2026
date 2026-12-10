import type GUI from 'lil-gui'
import type PlasticLook from './PlasticLook'
import { TONE_MAPPINGS } from './PlasticLook'
import { ROLE_LABELS } from './lookFile'

/**
 * The look's own controls (tone mapping, global gloss, one folder per part), shared by the
 * game's debug GUI and the Plastic look tuner so both edit the same values the same way.
 * Returns the part folders by role name, so a click on the model can open the right one.
 */
export function addPlasticLookGui(folder: GUI, look: PlasticLook) {
    const refresh = () => look.update()
    const config = look.config
    const g = config.global

    const display = folder.addFolder('tone mapping (plastic only)')
    display.add(config.scene, 'toneMapping', Object.keys(TONE_MAPPINGS)).name('tone mapping').onChange(refresh)
    display.add(config.scene, 'exposure', 0.2, 2.5, 0.01).onChange(refresh)

    const global = folder.addFolder('global gloss')
    global.add(g, 'cheap').name('cheap mode (no clearcoat)').onChange(refresh)
    global.add(g, 'cheapCoatToRoughness', 0, 1, 0.01).name('cheap: coat → roughness').onChange(refresh)
    global.add(g, 'clearcoatMultiplier', 0, 1.5, 0.01).name('clearcoat ×').onChange(refresh)
    global.add(g, 'clearcoatRoughnessOffset', -0.2, 0.5, 0.01).name('coat roughness +').onChange(refresh)
    global.add(g, 'roughnessOffset', -0.3, 0.3, 0.01).name('roughness +').onChange(refresh)
    global.add(g, 'specularMultiplier', 0, 2, 0.01).name('specular ×').onChange(refresh)
    global.addColor(g, 'sheenColor').name('sheen tint').onChange(refresh)
    global.add(g, 'sheenRoughness', 0, 1, 0.01).name('sheen roughness').onChange(refresh)
    global.add(g, 'emissiveIntensity', 0, 4, 0.01).name('lamp glow').onChange(refresh)

    const parts = folder.addFolder('parts')
    const partFolders: Record<string, GUI> = {}
    for (const [name, role] of Object.entries(config.roles)) {
        const part = parts.addFolder(ROLE_LABELS[name] ?? name)
        part.add(role, 'roughness', 0, 1, 0.01).onChange(refresh)
        part.add(role, 'metalness', 0, 1, 0.01).onChange(refresh)
        part.add(role, 'clearcoat', 0, 1, 0.01).onChange(refresh)
        part.add(role, 'clearcoatRoughness', 0, 1, 0.01).name('coat roughness').onChange(refresh)
        part.add(role, 'specular', 0, 2, 0.01).onChange(refresh)
        part.add(role, 'sheen', 0, 1, 0.01).onChange(refresh)
        partFolders[name] = part
    }
    return { parts, partFolders }
}

/** Copies existing keys only, so the GUI's bindings to nested objects stay valid. */
export function deepAssign(target: any, source: any) {
    for (const key of Object.keys(target)) {
        if (!(key in source)) continue
        if (target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) deepAssign(target[key], source[key])
        else target[key] = source[key]
    }
}
