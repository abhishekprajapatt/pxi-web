import mongoose, { Document, Schema, type Types } from 'mongoose';

export interface ArtifactDocument extends Document {
  _id: Types.ObjectId;
  userId: string;
  title: string;
  type: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

const ArtifactSchema = new Schema<ArtifactDocument>(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    type: { type: String, default: 'Document', maxlength: 40 },
    content: { type: String, default: '', maxlength: 100_000 },
  },
  { timestamps: true },
);

const Artifact =
  mongoose.models.Artifact ||
  mongoose.model<ArtifactDocument>('Artifact', ArtifactSchema);

export default Artifact;
