import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Booking, BookingDocument } from '../schemas/booking.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';

@Injectable()
export class BookingRepository extends TenantScopedRepository<BookingDocument> {
  constructor(@InjectModel(Booking.name) bookingModel: Model<BookingDocument>) {
    super(bookingModel);
  }
}
