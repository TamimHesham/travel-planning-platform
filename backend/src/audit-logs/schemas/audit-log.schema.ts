import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AuditAction, AuditTargetType } from '../dto/audit-log.dto';

export type AuditLogDocument = HydratedDocument<AuditLog>;

// GEN-07: No password, token, request body or arbitrary metadata is persisted.
@Schema({ collection: 'audit_logs', versionKey: false })
export class AuditLog {
  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  actorId: Types.ObjectId;

  @Prop({ type: String, enum: AuditAction, required: true, immutable: true })
  action: AuditAction;

  @Prop({
    type: String,
    enum: AuditTargetType,
    required: true,
    immutable: true,
  })
  targetType: AuditTargetType;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  targetId: Types.ObjectId;

  @Prop({ type: Date, required: true, default: Date.now, immutable: true })
  createdAt: Date;

  @Prop({ type: String, immutable: true })
  legacyAction?: string;

  @Prop({ type: String, immutable: true })
  performedBy?: string;

  @Prop({ type: String, immutable: true })
  targetUserId?: string;

  @Prop({ type: Object, immutable: true })
  details?: { assignedProviderId?: string };

  @Prop({ type: String, immutable: true })
  ipAddress?: string;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ createdAt: -1, _id: -1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
AuditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
