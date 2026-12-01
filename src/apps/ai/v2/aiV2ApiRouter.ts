import { Router } from 'express';
import { aiV2Controller } from './aiV2Controller';
import {
  blockV2InPublicEnv,
  v2JsonParser,
  handleV2PayloadError,
} from './aiV2Guard';

const aiV2ApiRouter = Router();

aiV2ApiRouter.use(blockV2InPublicEnv);
aiV2ApiRouter.use(v2JsonParser);
aiV2ApiRouter.use(handleV2PayloadError);

aiV2ApiRouter.get('/conversations', aiV2Controller.getConversations);
aiV2ApiRouter.post('/conversations', aiV2Controller.createConversation);
aiV2ApiRouter.get('/conversations/:id/turns', aiV2Controller.getConversationTurns);
aiV2ApiRouter.post('/conversations/:id/turns', aiV2Controller.postConversationTurn);

export default aiV2ApiRouter;
