
import { Router } from 'express';
import { searchUsers, searchValidation } from '../controllers/userController';
import authMiddleware from '../middleware/authMiddleware';

const router = Router();

// Every route here requires a logged-in user
router.use(authMiddleware);

router.get('/search', searchValidation, searchUsers);

export default router;
