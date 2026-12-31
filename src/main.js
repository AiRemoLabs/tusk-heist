// Entry point: real modules, one boot.
import { desktop } from './landing/device.js';
import { boot } from './game/boot.js';
import { createTerrain } from './world/terrain.js';
import { createWater } from './world/water.js';
import { createVegetation } from './world/vegetation.js';
import { createSettlements } from './world/settlements.js';
import { createPipeline } from './render/pipeline.js';
import { createElephant } from './actors/elephant.js';
import { loadModels } from './actors/models.js';
import { createPerson as createHuman, setGround } from './actors/people-model.js';
import { createJeep, createBike } from './actors/vehicles-model.js';
if (!desktop) location.replace('./index.html#desktop'); // phones and tablets cannot play yet
else boot({ loadModels, setGround, createTerrain, createWater, createVegetation, createSettlements, createPipeline, createElephant, createHuman, createJeep, createBike }, document.getElementById('view'));
