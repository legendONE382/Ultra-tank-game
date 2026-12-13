import { TankGameEngine } from './engine';

// A separate Vite entry keeps the WebGL engine out of the initial single-file menu.
declare global { interface Window { IronfrontRuntime: typeof TankGameEngine } }
window.IronfrontRuntime = TankGameEngine;