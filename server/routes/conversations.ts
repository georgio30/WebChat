
import { Router } from 'express';
import {
    listConversations,
    createConversation,
    createConversationValidation,
    getMessages,
    getMessagesValidation
} from '../controllers/conversationController';
import authMiddleware from '../middleware/authMiddleware';

const router = Router();

// Every route here requires a logged-in user
router.use(authMiddleware);

router.get('/', listConversations);

router.post('/', createConversationValidation, createConversation);

router.get('/:id/messages', getMessagesValidation, getMessages);

export default router;
