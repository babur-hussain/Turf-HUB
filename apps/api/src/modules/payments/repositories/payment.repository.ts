import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Payment, PaymentDocument } from '../schemas/payment.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';

@Injectable()
export class PaymentRepository extends TenantScopedRepository<PaymentDocument> {
  constructor(@InjectModel(Payment.name) paymentModel: Model<PaymentDocument>) {
    super(paymentModel);
  }
}
