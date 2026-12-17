import Experience from '../Experience'
import StorybookWorld from '../worlds/StorybookWorld'

new Experience(document.querySelector('canvas') as HTMLCanvasElement, (experience) => new StorybookWorld(experience))
