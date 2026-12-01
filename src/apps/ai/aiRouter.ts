import { Router } from 'express';
import { aiController } from './aiController';

const aiRouter = Router();

aiRouter.get('/', aiController.renderIndex);
aiRouter.post('/ask', aiController.askQuestion);

export default aiRouter;
