import { Document, Model, Schema, model } from 'mongoose';

export interface IAgendaJobConfig extends Document {
    name: string;
    enabled: boolean;
    cron: string;
    timezone: string;
    timeoutMs: number;
    concurrency: number;
    updatedBy?: string;
    createdAt: Date;
    updatedAt: Date;
}

const agendaJobConfigSchema = new Schema<IAgendaJobConfig>({
    name: { type: String, required: true, unique: true, index: true },
    enabled: { type: Boolean, required: true, default: true },
    cron: { type: String, required: true },
    timezone: { type: String, required: true },
    timeoutMs: { type: Number, required: true, min: 1 },
    concurrency: { type: Number, required: true, min: 1 },
    updatedBy: { type: String },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
}, {
    collection: 'agendaJobConfigs',
    versionKey: false,
});

const AgendaJobConfig: Model<IAgendaJobConfig> = model<IAgendaJobConfig>('AgendaJobConfig', agendaJobConfigSchema);

export default AgendaJobConfig;
