import fs from "node:fs";
import path from "node:path";
import type { DatabaseSchema, FitScoreAnalysis, FitScoreHistoryRecord, LookRecord, PlanRecord, SafeUser, SharedFitRecord, UserRecord, WardrobeItemRecord } from "./types.js";

function resolveDataDir(): string {
  if (process.env.VERCEL) return "/tmp/fitynx-data";
  const cwd = process.cwd();
  // Support running from repo root or from server/ workspace directory
  if (fs.existsSync(path.join(cwd, "server/src"))) {
    return path.join(cwd, "server/data");
  }
  return path.join(cwd, "data");
}

const DATA_DIR = resolveDataDir();
const DB_FILE = path.join(DATA_DIR, "database.json");

function ensureDirectoryExists(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getInitialDatabase(): DatabaseSchema {
  return {
    users: [],
    wardrobe: [],
    looks: [],
    plans: [],
    fitscores: [],
    sharedFits: [],
  };
}

function getSupabaseConfig(): { url: string; key: string; table: string } | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY)?.trim();
  if (!url || !key) return null;
  return {
    url: url.replace(/\/+$/, ""),
    key,
    table: process.env.SUPABASE_KV_TABLE?.trim() || "fitynx_state",
  };
}

class Database {
  private data: DatabaseSchema;
  private cloudInitPromise: Promise<void> | null = null;
  private cloudHydrated = false;
  private cloudWriteChain: Promise<void> = Promise.resolve();
  private lastCloudSyncAt: number | null = null;
  private lastCloudError: string | null = null;

  constructor() {
    try {
      ensureDirectoryExists(DATA_DIR);
    } catch (err) {
      console.warn("Could not initialize data directory, using in-memory store:", err);
    }
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, "utf-8");
        this.data = JSON.parse(raw);
        if (!this.data.users) this.data.users = [];
        if (!this.data.wardrobe) this.data.wardrobe = [];
        if (!this.data.looks) this.data.looks = [];
        if (!this.data.plans) this.data.plans = [];
        if (!this.data.fitscores) this.data.fitscores = [];
        if (!this.data.sharedFits) this.data.sharedFits = [];
      } catch (err) {
        console.error("Error reading database, creating new database instance:", err);
        this.data = getInitialDatabase();
        this.save();
      }
    } else {
      this.data = getInitialDatabase();
      this.save();
    }
  }

  async ensureReady(): Promise<void> {
    if (this.cloudHydrated) return;
    const cfg = getSupabaseConfig();
    if (!cfg) {
      this.cloudHydrated = true;
      return;
    }
    if (!this.cloudInitPromise) {
      this.cloudInitPromise = (async () => {
        try {
          const res = await fetch(
            `${cfg.url}/rest/v1/${encodeURIComponent(cfg.table)}?id=eq.main&select=payload`,
            {
              headers: {
                apikey: cfg.key,
                Authorization: `Bearer ${cfg.key}`,
                Accept: "application/json",
              },
            }
          );
          if (res.ok) {
            const rows = (await res.json()) as Array<{ payload?: DatabaseSchema }>;
            const remote = rows?.[0]?.payload;
            if (remote && typeof remote === "object") {
              this.data = {
                users: Array.isArray(remote.users) ? remote.users : this.data.users,
                wardrobe: Array.isArray(remote.wardrobe) ? remote.wardrobe : this.data.wardrobe,
                looks: Array.isArray(remote.looks) ? remote.looks : this.data.looks,
                plans: Array.isArray(remote.plans) ? remote.plans : this.data.plans,
                fitscores: Array.isArray(remote.fitscores) ? remote.fitscores : this.data.fitscores,
                sharedFits: Array.isArray(remote.sharedFits) ? remote.sharedFits : this.data.sharedFits,
              };
              this.lastCloudSyncAt = Date.now();
              this.lastCloudError = null;
            }
          } else {
            this.lastCloudError = `Supabase read HTTP ${res.status}`;
          }
        } catch (err) {
          this.lastCloudError = err instanceof Error ? err.message : "Supabase sync read failed";
        } finally {
          this.cloudHydrated = true;
        }
      })();
    }
    await this.cloudInitPromise;
  }

  getStorageStatus() {
    const cfg = getSupabaseConfig();
    const isVercel = Boolean(process.env.VERCEL);
    return {
      mode: cfg ? "supabase_cloud" : isVercel ? "ephemeral_tmp" : "local_json",
      cloudConfigured: Boolean(cfg),
      cloudHydrated: this.cloudHydrated,
      lastCloudSyncAt: this.lastCloudSyncAt,
      lastCloudError: this.lastCloudError,
    } as const;
  }

  private save(): void {
    try {
      ensureDirectoryExists(DATA_DIR);
      const tempFile = `${DB_FILE}.tmp.${Date.now()}`;
      fs.writeFileSync(tempFile, JSON.stringify(this.data, null, 2), "utf-8");
      fs.renameSync(tempFile, DB_FILE);
    } catch (err) {
      console.error("Failed to write database file:", err);
    }

    const cfg = getSupabaseConfig();
    if (cfg) {
      const snapshot = JSON.stringify({ id: "main", payload: this.data });
      this.cloudWriteChain = this.cloudWriteChain.then(async () => {
        try {
          const res = await fetch(`${cfg.url}/rest/v1/${encodeURIComponent(cfg.table)}`, {
            method: "POST",
            headers: {
              apikey: cfg.key,
              Authorization: `Bearer ${cfg.key}`,
              "Content-Type": "application/json",
              Prefer: "resolution=merge-duplicates",
            },
            body: snapshot,
          });
          if (res.ok) {
            this.lastCloudSyncAt = Date.now();
            this.lastCloudError = null;
          } else {
            this.lastCloudError = `Supabase write HTTP ${res.status}`;
          }
        } catch (err) {
          this.lastCloudError = err instanceof Error ? err.message : "Supabase sync write failed";
        }
      });
    }
  }

  // --- Users ---
  getUserById(id: string): UserRecord | undefined {
    return this.data.users.find(u => u.id === id);
  }

  getUserByEmail(email: string): UserRecord | undefined {
    const clean = email.trim().toLowerCase();
    return this.data.users.find(u => u.email.toLowerCase() === clean);
  }

  createUser(user: UserRecord): UserRecord {
    this.data.users.push(user);
    this.save();
    return user;
  }

  updateUser(id: string, updates: Partial<UserRecord>): UserRecord | undefined {
    const index = this.data.users.findIndex(u => u.id === id);
    if (index === -1) return undefined;

    this.data.users[index] = {
      ...this.data.users[index],
      ...updates,
      id, // protect id
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return this.data.users[index];
  }

  toSafeUser(user: UserRecord): SafeUser {
    const { passwordHash, ...safe } = user;
    return safe;
  }

  // --- Wardrobe ---
  getWardrobeItems(userId: string): WardrobeItemRecord[] {
    return this.data.wardrobe.filter(item => item.userId === userId);
  }

  getWardrobeItem(userId: string, id: string): WardrobeItemRecord | undefined {
    return this.data.wardrobe.find(item => item.userId === userId && item.id === id);
  }

  addWardrobeItems(items: WardrobeItemRecord[]): WardrobeItemRecord[] {
    this.data.wardrobe.unshift(...items);
    this.save();
    return items;
  }

  updateWardrobeItem(userId: string, id: string, patch: Partial<WardrobeItemRecord>): WardrobeItemRecord | undefined {
    const index = this.data.wardrobe.findIndex(i => i.userId === userId && i.id === id);
    if (index === -1) return undefined;

    this.data.wardrobe[index] = {
      ...this.data.wardrobe[index],
      ...patch,
      id,
      userId,
    };
    this.save();
    return this.data.wardrobe[index];
  }

  deleteWardrobeItem(userId: string, id: string): boolean {
    const initialLength = this.data.wardrobe.length;
    this.data.wardrobe = this.data.wardrobe.filter(i => !(i.userId === userId && i.id === id));
    const changed = this.data.wardrobe.length !== initialLength;
    if (changed) this.save();
    return changed;
  }

  // --- Looks ---
  getLooks(userId: string): LookRecord[] {
    return this.data.looks.filter(l => l.userId === userId);
  }

  setLooks(userId: string, incomingLooks: LookRecord[]): LookRecord[] {
    // Keep saved looks and planned looks
    const plannedIds = new Set(this.data.plans.filter(p => p.userId === userId).map(p => p.lookId));
    const current = this.data.looks.filter(l => l.userId === userId);
    const toKeep = current.filter(
      l => (l.saved || plannedIds.has(l.id)) && !incomingLooks.some(n => n.id === l.id)
    );

    const userLooks = [...incomingLooks, ...toKeep].slice(0, 100);
    // Remove old user looks and append new set
    this.data.looks = this.data.looks.filter(l => l.userId !== userId).concat(userLooks);
    this.save();
    return userLooks;
  }

  toggleSavedLook(userId: string, lookId: string): LookRecord | undefined {
    const look = this.data.looks.find(l => l.userId === userId && l.id === lookId);
    if (!look) return undefined;

    look.saved = !look.saved;
    this.save();
    return look;
  }

  // --- Plans ---
  getPlans(userId: string): PlanRecord[] {
    return this.data.plans
      .filter(p => p.userId === userId)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  addPlan(plan: PlanRecord): PlanRecord {
    this.data.plans.push(plan);
    this.data.plans.sort((a, b) => a.date.localeCompare(b.date));
    this.save();
    return plan;
  }

  deletePlan(userId: string, planId: string): boolean {
    const initialLength = this.data.plans.length;
    this.data.plans = this.data.plans.filter(p => !(p.userId === userId && p.id === planId));
    const changed = this.data.plans.length !== initialLength;
    if (changed) this.save();
    return changed;
  }

  // --- FitScore Analyses ---
  getFitScores(userId: string): FitScoreHistoryRecord[] {
    return (this.data.fitscores || [])
      .filter(f => f.userId === userId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  getFitScore(userId: string, id: string): FitScoreHistoryRecord | undefined {
    return (this.data.fitscores || []).find(f => f.userId === userId && f.id === id);
  }

  addFitScore(record: FitScoreHistoryRecord): FitScoreHistoryRecord {
    if (!this.data.fitscores) this.data.fitscores = [];
    const others = this.data.fitscores.filter(f => f.userId !== record.userId);
    const mine = this.data.fitscores
      .filter(f => f.userId === record.userId && f.id !== record.id)
      .sort((a, b) => b.createdAt - a.createdAt);
    const nextMine = [record, ...mine].slice(0, 25);
    this.data.fitscores = [...others, ...nextMine];
    this.save();
    return record;
  }

  updateFitScore(userId: string, id: string, analysis: FitScoreAnalysis): FitScoreHistoryRecord | undefined {
    if (!this.data.fitscores) return undefined;
    const idx = this.data.fitscores.findIndex(f => f.userId === userId && f.id === id);
    if (idx === -1) return undefined;
    this.data.fitscores[idx] = {
      ...this.data.fitscores[idx],
      analysis,
    };
    this.save();
    return this.data.fitscores[idx];
  }

  deleteFitScore(userId: string, id: string): boolean {
    if (!this.data.fitscores) return false;
    const initialLength = this.data.fitscores.length;
    this.data.fitscores = this.data.fitscores.filter(f => !(f.userId === userId && f.id === id));
    const changed = this.data.fitscores.length !== initialLength;
    if (changed) this.save();
    return changed;
  }

  clearFitScores(userId: string): void {
    if (!this.data.fitscores) return;
    this.data.fitscores = this.data.fitscores.filter(f => f.userId !== userId);
    this.save();
  }

  // --- Public Shareable FitScore Cards & Friend Polls ---
  addSharedFit(record: SharedFitRecord): SharedFitRecord {
    if (!this.data.sharedFits) this.data.sharedFits = [];
    this.data.sharedFits = [record, ...this.data.sharedFits.filter(s => s.id !== record.id)].slice(0, 100);
    this.save();
    return record;
  }

  getSharedFit(shareId: string): SharedFitRecord | undefined {
    return (this.data.sharedFits || []).find(s => s.id === shareId);
  }

  voteSharedFit(shareId: string, label: string): SharedFitRecord | undefined {
    if (!this.data.sharedFits) return undefined;
    const item = this.data.sharedFits.find(s => s.id === shareId);
    if (!item || !item.battle) return undefined;
    const valid = item.battle.outfits.some(o => o.label === label);
    if (!valid) return undefined;
    item.battle.votes[label] = (item.battle.votes[label] || 0) + 1;
    this.save();
    return item;
  }

  // --- Wipe Data for User ---
  wipeUserData(userId: string): void {
    this.data.wardrobe = this.data.wardrobe.filter(w => w.userId !== userId);
    this.data.looks = this.data.looks.filter(l => l.userId !== userId);
    this.data.plans = this.data.plans.filter(p => p.userId !== userId);
    if (this.data.fitscores) {
      this.data.fitscores = this.data.fitscores.filter(f => f.userId !== userId);
    }
    this.save();
  }
}

export const db = new Database();

