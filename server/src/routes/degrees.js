import { Router } from 'express';
import { degreeNames } from '../dictionary.js';

// public: the degree box on the profile form
export const degrees = Router();
degrees.get('/', async (req, res) => res.json(await degreeNames()));
