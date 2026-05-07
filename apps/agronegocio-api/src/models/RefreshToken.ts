import { Schema, model, Document, Types } from 'mongoose'

export interface IRefreshToken extends Document {
  userId: Types.ObjectId
  jti: string
  tokenHash: string
  expiresAt: Date
  createdAt: Date
}

const RefreshTokenSchema = new Schema<IRefreshToken>(
  {
    userId:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    jti:       { type: String, required: true, unique: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
)

export const RefreshToken = model<IRefreshToken>('RefreshToken', RefreshTokenSchema)
