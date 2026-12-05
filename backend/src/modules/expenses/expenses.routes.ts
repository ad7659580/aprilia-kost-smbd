import { Router } from 'express';
import { expensesController } from './expenses.controller';
import { authGuard } from '../../middlewares/authGuard';
import { roleGuard } from '../../middlewares/roleGuard';
import { validateRequest } from '../../middlewares/validate';
import { CreateExpenseSchema } from './expenses.validation';

const router = Router();

router.use(authGuard, roleGuard(['OWNER']));

router.get('/', expensesController.getAllExpenses);
router.post(
  '/',
  validateRequest(CreateExpenseSchema, { fieldErrorCodes: { 'body.category': 'ERR-VAL-10' } }),
  expensesController.createExpense
);

export default router;
