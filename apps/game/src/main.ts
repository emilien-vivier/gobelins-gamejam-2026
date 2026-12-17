import Experience from './Experience'
import GameWorld from './worlds/GameWorld'

new Experience(document.querySelector('canvas') as HTMLCanvasElement, (experience) => new GameWorld(experience))
