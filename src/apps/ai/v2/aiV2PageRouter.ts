import { Router } from 'express';
import { aiV2Controller } from './aiV2Controller';

const aiV2PageRouter = Router();

aiV2PageRouter.get('/', aiV2Controller.renderV2Page);

export default aiV2PageRouter;
