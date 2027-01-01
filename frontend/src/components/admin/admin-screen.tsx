"use client";

import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Building2,
  KeyRound,
  MessageCircle,
  Plus,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Store,
  Users,
  Warehouse,
} from "lucide-react";
import { api, type AuditLogRecord, type DeviceRecord, type NotificationConfig, type OutletRecord, type Permission, type Role, type UserRecord, type WarehouseRecord, type ThirdPartyBillProvider } from "@/lib/api";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";

type UserForm = {
  fullName: string;
  email: string;
  password: string;
  roleId: string;
};

type RoleForm = {
  name: string;
  description: string;
  permissionIds: string[];
};

type OutletForm = {
  name: string;
  address: string;
  phone: string;
  logoUrl: string;
};

const userStatusStyles: Record<"ACTIVE" | "INACTIVE", string> = {
  ACTIVE: "bg-emerald-100 text-emerald-700",
  INACTIVE: "bg-rose-100 text-rose-700",
};

export function AdminScreen() {
  const session = api.getSession();
  const sessionKey = session?.accessToken ?? "";
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRecord[]>([]);
  const [warehouseForm, setWarehouseForm] = useState({ name: "", address: "" });
  const [editingWarehouseId, setEditingWarehouseId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [userForm, setUserForm] = useState<UserForm>({
    fullName: "",
    email: "",
    password: "",
    roleId: "",
  });
  const [roleForm, setRoleForm] = useState<RoleForm>({
    name: "",
    description: "",
    permissionIds: [],
  });
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [outletForm, setOutletForm] = useState<OutletForm>({
    name: "",
    address: "",
    phone: "",
    logoUrl: "",
  });
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [deviceForm, setDeviceForm] = useState({
    deviceId: "",
    label: "",
    platform: "",
    defaultOutletId: "",
  });
  const [activeTab, setActiveTab] = useState<"users" | "outlets" | "third-party-bills" | "warehouses" | "devices" | "whatsapp" | "activity">("users");
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditLoading, setAuditLoading] = useState(false);
  const [totpStatus, setTotpStatus] = useState<{ enabled: boolean; enrolledAt: string | null } | null>(null);
  const [totpSetup, setTotpSetup] = useState<{ qrCode: string; secret: string; enabled: boolean } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [resettingTotpUserId, setResettingTotpUserId] = useState<string | null>(null);
  const [thirdPartyProviders, setThirdPartyProviders] = useState<ThirdPartyBillProvider[]>([]);
  const [thirdPartyProviderForm, setThirdPartyProviderForm] = useState({ name: "", referenceLabel: "Account / meter / customer number", defaultFee: "", sortOrder: "0", isActive: true });
  const [editingThirdPartyProviderId, setEditingThirdPartyProviderId] = useState<string | null>(null);
  const [notificationConfig, setNotificationConfig] = useState<NotificationConfig | null>(null);
  const [notificationForm, setNotificationForm] = useState({
    isEnabled: false,
    provider: "META_CLOUD",
    phoneNumberId: "",
    businessAccountId: "",
    accessToken: "",
    templateLanguage: "en",
  });

  const loadAdminData = async (preserveFormState = false) => {
    const [usersResponse, devicesResponse, rolesResponse, permissionsResponse, outletsResponse, warehousesResponse, notificationResponse, thirdPartyProvidersResponse] = await Promise.all([
      api.listUsers({ page: 1, limit: 100 }),
      api.listDevices({ page: 1, limit: 100 }),
      api.listRoles(),
      api.listPermissions(),
      api.listOutlets({ includeInactive: true }),
      api.listWarehouses({ includeInactive: true }),
      api.getNotificationConfig(),
      api.listThirdPartyBillProviders(true),
    ]);

    setUsers(usersResponse.data);
    setDevices(devicesResponse.data);
    setRoles(rolesResponse);
    setPermissions(permissionsResponse);
    setOutlets(outletsResponse);
    setWarehouses(warehousesResponse);
    setThirdPartyProviders(thirdPartyProvidersResponse);
    setNotificationConfig(notificationResponse);
    if (!preserveFormState) {
      setNotificationForm((current) => ({
        ...current,
        isEnabled: notificationResponse.isEnabled,
        provider: notificationResponse.provider,
        phoneNumberId: notificationResponse.phoneNumberId ?? "",
        businessAccountId: notificationResponse.businessAccountId ?? "",
        templateLanguage: notificationResponse.templateLanguage,
      }));
      setUserForm((current) => ({
        ...current,
        roleId: current.roleId || rolesResponse[0]?.id || "",
      }));
    }
  };

  useEffect(() => {
    if (!sessionKey) return;
    void api.getTotpStatus()
      .then(setTotpStatus)
      .catch(() => setTotpStatus(null));
  }, [sessionKey]);

  useEffect(() => {
    if (activeTab !== "activity" || !sessionKey) return;
    setAuditLoading(true);
    void api.listAuditLogs({ page: 1, limit: 50, search: auditSearch.trim() || undefined })
      .then((result) => setAuditLogs(result.data))
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load activity log"))
      .finally(() => setAuditLoading(false));
  }, [activeTab, auditSearch, sessionKey]);

  useEffect(() => {
    const bootstrap = async () => {
      if (!sessionKey) {
        setLoading(false);
        return;
      }

      try {
        setError(null);
        await loadAdminData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load admin data");
      } finally {
        setLoading(false);
      }
    };

    void bootstrap();
  }, [sessionKey]);

  useRealtimeRefresh(() => {
    void loadAdminData(true).catch((err) => setError(err instanceof Error ? err.message : "Failed to refresh admin data"));
    if (activeTab === "activity") {
      void api.listAuditLogs({ page: 1, limit: 50, search: auditSearch.trim() || undefined })
        .then((result) => setAuditLogs(result.data))
        .catch((err) => setError(err instanceof Error ? err.message : "Failed to refresh activity log"));
    }
  });

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return users;
    return users.filter((user) => {
      const roleName = user.role?.name ?? "";
      return (
        user.fullName.toLowerCase().includes(term) ||
        user.email.toLowerCase().includes(term) ||
        roleName.toLowerCase().includes(term)
      );
    });
  }, [search, users]);

  const createUser = async () => {
    if (!userForm.fullName || !userForm.email || !userForm.password || !userForm.roleId) return;

    try {
      setError(null);
      setMessage(null);
      await api.createUser(userForm);
      await loadAdminData();
      setUserForm({ fullName: "", email: "", password: "", roleId: roles[0]?.id ?? "" });
      setMessage("User created.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create user");
    }
  };

  const setupTotp = async () => {
    try {
      setError(null);
      setMessage(null);
      setTotpSetup(await api.setupTotp());
      setTotpCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to set up authenticator");
    }
  };

  const confirmTotp = async () => {
    if (!/^\d{6}$/.test(totpCode)) {
      setError("Enter the 6-digit authenticator code.");
      return;
    }
    try {
      setError(null);
      await api.confirmTotp(totpCode);
      setTotpSetup(null);
      setTotpCode("");
      setTotpStatus(await api.getTotpStatus());
      setMessage("Authenticator enabled for discount approval.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to enable authenticator");
    }
  };

  const resetUserAuthenticator = async (user: UserRecord) => {
    if (!window.confirm(`Reset Google Authenticator for ${user.fullName}? They will need to set it up again.`)) return;

    try {
      setError(null);
      setMessage(null);
      setResettingTotpUserId(user.id);
      await api.resetUserTotp(user.id);
      setUsers((current) => current.map((item) => item.id === user.id
        ? { ...item, totpEnabled: false, totpEnrolledAt: null }
        : item));
      setMessage(`Google Authenticator reset for ${user.fullName}. They must set it up again.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset authenticator");
    } finally {
      setResettingTotpUserId(null);
    }
  };

  const saveRole = async () => {
    if (!roleForm.name || !roleForm.description) return;

    try {
      setError(null);
      setMessage(null);
      if (editingRoleId) {
        await api.assignRolePermissions(editingRoleId, roleForm.permissionIds);
        setMessage("Role permissions updated.");
      } else {
        await api.createRole(roleForm);
        setMessage("Role created.");
      }
      await loadAdminData();
      setEditingRoleId(null);
      setRoleForm({ name: "", description: "", permissionIds: [] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save role");
    }
  };

  const startEditingRole = (role: Role) => {
    setEditingRoleId(role.id);
    setRoleForm({
      name: role.name,
      description: role.description ?? "",
      permissionIds: (role.permissions ?? []).map((item) => item.permission.id),
    });
  };

  const cancelEditingRole = () => {
    setEditingRoleId(null);
    setRoleForm({ name: "", description: "", permissionIds: [] });
  };

  const createOutlet = async () => {
    if (!outletForm.name) return;

    try {
      setError(null);
      setMessage(null);
      await api.createOutlet({
        name: outletForm.name,
        address: outletForm.address || undefined,
        phone: outletForm.phone || undefined,
        logoUrl: outletForm.logoUrl || undefined,
      });
      await loadAdminData();
      setOutletForm({ name: "", address: "", phone: "", logoUrl: "" });
      setMessage("Outlet created.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create outlet");
    }
  };

  const removeOutlet = async (outlet: OutletRecord) => {
    if (!window.confirm(`Remove outlet "${outlet.name}"? Historical records will be preserved.`)) return;

    try {
      setError(null);
      setMessage(null);
      await api.removeOutlet(outlet.id);
      await loadAdminData();
      setMessage("Outlet removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove outlet");
    }
  };

  const saveThirdPartyProvider = async () => {
    if (!thirdPartyProviderForm.name.trim()) {
      setError("Provider name is required.");
      return;
    }

    try {
      setError(null);
      setMessage(null);
      const payload = {
        name: thirdPartyProviderForm.name.trim(),
        referenceLabel: thirdPartyProviderForm.referenceLabel.trim() || "Account / meter / customer number",
        defaultFee: Number(thirdPartyProviderForm.defaultFee) || 0,
        sortOrder: Number(thirdPartyProviderForm.sortOrder) || 0,
        isActive: thirdPartyProviderForm.isActive,
      };
      if (editingThirdPartyProviderId) {
        await api.updateThirdPartyBillProvider(editingThirdPartyProviderId, payload);
        setMessage("Third-party bill provider updated.");
      } else {
        await api.createThirdPartyBillProvider(payload);
        setMessage("Third-party bill provider created.");
      }
      setEditingThirdPartyProviderId(null);
      setThirdPartyProviderForm({ name: "", referenceLabel: "Account / meter / customer number", defaultFee: "", sortOrder: "0", isActive: true });
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save third-party bill provider");
    }
  };

  const editThirdPartyProvider = (provider: ThirdPartyBillProvider) => {
    setEditingThirdPartyProviderId(provider.id);
    setThirdPartyProviderForm({
      name: provider.name,
      referenceLabel: provider.referenceLabel,
      defaultFee: Number(provider.defaultFee).toFixed(2),
      sortOrder: String(provider.sortOrder),
      isActive: provider.isActive,
    });
  };

  const saveWarehouse = async () => {
    if (!warehouseForm.name.trim()) return;

    try {
      setError(null);
      setMessage(null);
      if (editingWarehouseId) {
        await api.updateWarehouse(editingWarehouseId, {
          name: warehouseForm.name.trim(),
          address: warehouseForm.address.trim() || null,
        });
        setMessage("Warehouse updated.");
      } else {
        await api.createWarehouse({
          name: warehouseForm.name.trim(),
          address: warehouseForm.address.trim() || undefined,
        });
        setMessage("Warehouse created.");
      }
      setEditingWarehouseId(null);
      setWarehouseForm({ name: "", address: "" });
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save warehouse");
    }
  };

  const editWarehouse = (warehouse: WarehouseRecord) => {
    setEditingWarehouseId(warehouse.id);
    setWarehouseForm({ name: warehouse.name, address: warehouse.address ?? "" });
  };

  const removeWarehouse = async (warehouse: WarehouseRecord) => {
    if (!window.confirm(`Remove warehouse "${warehouse.name}"? Historical records will be preserved.`)) return;

    try {
      setError(null);
      setMessage(null);
      await api.removeWarehouse(warehouse.id);
      await loadAdminData();
      setMessage("Warehouse removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove warehouse");
    }
  };

  const saveNotificationConfig = async () => {
    try {
      setError(null);
      setMessage(null);
      const saved = await api.updateNotificationConfig({
        ...notificationForm,
        accessToken: notificationForm.accessToken || undefined,
      });
      setNotificationConfig(saved);
      setNotificationForm((current) => ({ ...current, accessToken: "" }));
      setMessage("WhatsApp configuration saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save WhatsApp configuration");
    }
  };

  const updateUserRole = async (user: UserRecord, roleId: string) => {
    try {
      setError(null);
      setMessage(null);
      await api.updateUser(user.id, { roleId });
      await loadAdminData();
      setMessage("User role updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user role");
    }
  };

  const toggleUserStatus = async (user: UserRecord) => {
    try {
      setError(null);
      setMessage(null);
      await api.updateUser(user.id, { isActive: !user.isActive });
      await loadAdminData();
      setMessage("User status updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user");
    }
  };

  const togglePermission = (permissionId: string) => {
    setRoleForm((current) => ({
      ...current,
      permissionIds: current.permissionIds.includes(permissionId)
        ? current.permissionIds.filter((id) => id !== permissionId)
        : [...current.permissionIds, permissionId],
    }));
  };

  const addDevice = () => {
    if (!deviceForm.deviceId.trim()) return;
    setError(null);
    setMessage(null);
    void api.createDevice({
      deviceId: deviceForm.deviceId.trim(),
      label: deviceForm.label.trim() || undefined,
      platform: deviceForm.platform.trim() || undefined,
      defaultOutletId: deviceForm.defaultOutletId || undefined,
      isAllowed: false,
      isActive: true,
    })
      .then(async () => {
        await loadAdminData();
        setDeviceForm({ deviceId: "", label: "", platform: "", defaultOutletId: "" });
        setMessage("Device created.");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to create device"));
  };

  const setDeviceDefaultOutlet = (id: string, defaultOutletId: string | null) => {
    setError(null);
    setMessage(null);
    void api.updateDevice(id, { defaultOutletId })
      .then(async () => {
        await loadAdminData();
        setMessage("Device default outlet updated.");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to update device outlet"));
  };

  const toggleDeviceApproval = (id: string) => {
    const target = devices.find((d) => d.id === id);
    if (!target) return;
    setError(null);
    setMessage(null);
    void api.updateDevice(id, { isAllowed: !target.isAllowed })
      .then(async () => {
        await loadAdminData();
        setMessage("Device approval status updated.");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to update device"));
  };

  const toggleDeviceActive = (id: string) => {
    const target = devices.find((d) => d.id === id);
    if (!target) return;
    setError(null);
    setMessage(null);
    void api.updateDevice(id, { isActive: !target.isActive })
      .then(async () => {
        await loadAdminData();
        setMessage("Device access state updated.");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to update device"));
  };

  if (!session) {
    return (
      <div className="rounded-[28px] border border-line bg-white p-8">
        <h2 className="text-2xl font-bold">Administration</h2>
        <p className="mt-3 text-sm text-muted">Sign in first to manage users, roles, and outlets.</p>
        <Link href="/login" className="btn-primary mt-5 inline-flex">
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5 xl:h-[calc(100vh-6rem)] xl:flex xl:flex-col">
      <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-center 2xl:justify-between 2xl:shrink-0">
        <div className="flex flex-wrap gap-3">
          <div className="rounded-[24px] border border-line bg-white px-5 py-4">
            <p className="flex items-center gap-2 text-xs text-muted"><Users className="h-4 w-4" aria-hidden="true" />Users</p>
            <p className="mt-1 text-2xl font-bold">{users.length}</p>
          </div>
          <div className="rounded-[24px] border border-line bg-white px-5 py-4">
            <p className="flex items-center gap-2 text-xs text-muted"><Store className="h-4 w-4" aria-hidden="true" />Outlets</p>
            <p className="mt-1 text-2xl font-bold">{outlets.length}</p>
          </div>
          <div className="rounded-[24px] border border-line bg-white px-5 py-4">
            <p className="flex items-center gap-2 text-xs text-muted"><Smartphone className="h-4 w-4" aria-hidden="true" />Devices</p>
            <p className="mt-1 text-2xl font-bold">{devices.length}</p>
          </div>
        </div>
        <div className="flex w-full max-w-full flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1 2xl:w-auto 2xl:shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("users")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "users" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"
            }`}
          >
            <span className="inline-flex items-center gap-2"><Users className="h-4 w-4" aria-hidden="true" />User Management</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("outlets")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "outlets" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"
            }`}
          >
            <span className="inline-flex items-center gap-2"><Store className="h-4 w-4" aria-hidden="true" />Outlet Management</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("third-party-bills")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "third-party-bills" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"
            }`}
          >
            <span className="inline-flex items-center gap-2"><ReceiptText className="h-4 w-4" aria-hidden="true" />Third-Party Bills</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("warehouses")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "warehouses" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"
            }`}
          >
            <span className="inline-flex items-center gap-2"><Warehouse className="h-4 w-4" aria-hidden="true" />Warehouse Management</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("devices")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "devices" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"
            }`}
          >
            <span className="inline-flex items-center gap-2"><Smartphone className="h-4 w-4" aria-hidden="true" />Device Management</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("activity")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "activity" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"
            }`}
          >
            <span className="inline-flex items-center gap-2"><Activity className="h-4 w-4" aria-hidden="true" />Activity</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("whatsapp")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "whatsapp" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"
            }`}
          >
            <span className="inline-flex items-center gap-2"><MessageCircle className="h-4 w-4" aria-hidden="true" />WhatsApp</span>
          </button>
        </div>
      </div>

      {loading ? <div className="max-w-3xl"><LoadingSkeleton variant="cards" rows={3} /></div> : null}
      {(session?.user?.role === "MANAGER" || session?.user?.role === "SUPER_ADMIN" || session?.user?.role === "DEVELOPER") && (
        <div className="rounded-[24px] border border-line bg-white p-4 xl:shrink-0">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Google Authenticator</p>
              <h3 className="mt-1 flex items-center gap-2 text-lg font-bold"><ShieldCheck className="h-5 w-5 text-brand" aria-hidden="true" />Discount approval</h3>
              <p className="mt-1 text-xs text-muted">
                {totpStatus?.enabled ? "Authenticator is enabled for 6-digit discount approvals." : "Authenticator is not configured."}
              </p>
            </div>
            {!totpStatus?.enabled && !totpSetup && (
              <button type="button" onClick={setupTotp} className="btn-primary">Set up authenticator</button>
            )}
          </div>
          {totpSetup && (
            <div className="mt-4 grid gap-4 rounded-2xl bg-surface p-4 sm:grid-cols-[180px_1fr]">
              <img src={totpSetup.qrCode} alt="Authenticator QR code" className="h-44 w-44 rounded-xl bg-white p-2" />
              <div>
                <p className="text-sm font-semibold">Scan in Google Authenticator</p>
                <p className="mt-2 break-all rounded-xl border border-line bg-white px-3 py-2 font-mono text-xs text-muted">{totpSetup.secret}</p>
                <label className="mt-3 block text-xs font-medium text-muted">6-digit code
                  <input
                    value={totpCode}
                    onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    inputMode="numeric"
                    placeholder="000000"
                    className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2.5 font-mono text-sm outline-none"
                  />
                </label>
                <button type="button" onClick={confirmTotp} disabled={!/^\d{6}$/.test(totpCode)} className="btn-primary mt-3 disabled:opacity-50">Confirm setup</button>
              </div>
            </div>
          )}
        </div>
      )}
      {error ? <p className="text-sm font-medium text-rose-600">{error}</p> : null}
      {message ? <p className="text-sm font-medium text-emerald-700">{message}</p> : null}

      {activeTab === "users" && (
        <div className="min-w-0 space-y-5 xl:flex-1 xl:overflow-y-auto">
          <div className="min-w-0 rounded-[28px] border border-line bg-white p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Manage users</p>
                <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Users className="h-5 w-5 text-brand" aria-hidden="true" />Team members</h3>
              </div>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, email, role"
                className="w-full rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm outline-none ring-brand/30 transition focus:ring lg:w-80"
              />
            </div>

            <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
              <div className="min-w-0 rounded-[24px] border border-line bg-surface p-4">
                <h4 className="flex items-center gap-2 font-semibold"><Plus className="h-4 w-4 text-brand" aria-hidden="true" />Add user</h4>
                <div className="mt-4 space-y-3">
                  <input
                    value={userForm.fullName}
                    onChange={(event) => setUserForm((current) => ({ ...current, fullName: event.target.value }))}
                    placeholder="Full name"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  />
                  <input
                    value={userForm.email}
                    onChange={(event) => setUserForm((current) => ({ ...current, email: event.target.value }))}
                    placeholder="Email address"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  />
                  <input
                    value={userForm.password}
                    onChange={(event) => setUserForm((current) => ({ ...current, password: event.target.value }))}
                    placeholder="Temporary password"
                    type="password"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  />
                  <select
                    value={userForm.roleId}
                    onChange={(event) => setUserForm((current) => ({ ...current, roleId: event.target.value }))}
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  >
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={createUser} className="btn-primary w-full">
                    Create user
                  </button>
                </div>
              </div>

              <div className="min-w-0 overflow-hidden rounded-[24px] border border-line">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-line text-sm">
                    <thead className="bg-surface text-left text-muted">
                      <tr>
                        <th className="px-4 py-3 font-medium">User</th>
                        <th className="px-4 py-3 font-medium">Role</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-white">
                      {filteredUsers.map((user) => {
                        const status = user.isActive === false ? "INACTIVE" : "ACTIVE";
                        const elevatedRole = ["SUPER_ADMIN", "MANAGER", "DEVELOPER"].includes(user.role?.name ?? "");
                        const canResetAuthenticator = session?.user?.accountRole === "DEVELOPER" && elevatedRole;
                        return (
                          <tr key={user.id}>
                            <td className="px-4 py-3">
                              <div>
                                <p className="font-semibold text-ink">{user.fullName}</p>
                                <p className="mt-1 text-xs text-muted">{user.email}</p>
                                {canResetAuthenticator && (
                                  <p className="mt-1 text-xs text-muted">
                                    Google Authenticator: {user.totpEnabled ? "Enabled" : "Not enabled"}
                                  </p>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-muted">
                              <select
                                value={user.role?.id ?? ""}
                                onChange={(event) => updateUserRole(user, event.target.value)}
                                className="rounded-xl border border-line bg-white px-2.5 py-2 text-xs font-semibold text-ink outline-none"
                              >
                                {roles.map((role) => (
                                  <option key={role.id} value={role.id}>{role.name}</option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${userStatusStyles[status]}`}>
                                {status}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col items-start gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleUserStatus(user)}
                                  className="rounded-xl border border-line px-3 py-2 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
                                >
                                  Toggle status
                                </button>
                                {canResetAuthenticator && (
                                  <button
                                    type="button"
                                    onClick={() => resetUserAuthenticator(user)}
                                    disabled={resettingTotpUserId !== null}
                                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-700 transition hover:border-amber-400 disabled:opacity-50"
                                  >
                                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                    {resettingTotpUserId === user.id ? "Resetting…" : "Reset authenticator"}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-[28px] border border-line bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Manage roles</p>
                <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><ShieldCheck className="h-5 w-5 text-brand" aria-hidden="true" />Role templates</h3>
              </div>
              <span className="rounded-full bg-brand/10 px-3 py-1 text-sm font-semibold text-brand">
                {roles.length} roles
              </span>
            </div>

            <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div className="rounded-[24px] border border-line bg-surface p-4">
                <h4 className="flex items-center gap-2 font-semibold"><Plus className="h-4 w-4 text-brand" aria-hidden="true" />Create role</h4>
                <div className="mt-4 space-y-3">
                  <input
                    value={roleForm.name}
                    onChange={(event) => setRoleForm((current) => ({ ...current, name: event.target.value }))}
                    placeholder="Role name"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  />
                  <textarea
                    value={roleForm.description}
                    onChange={(event) => setRoleForm((current) => ({ ...current, description: event.target.value }))}
                    placeholder="Role description"
                    className="min-h-28 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  />
                  <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-line bg-white p-3">
                    {permissions.map((permission) => (
                      <label key={permission.id} className="flex items-start gap-3 text-sm text-ink">
                        <input
                          type="checkbox"
                          checked={roleForm.permissionIds.includes(permission.id)}
                          onChange={() => togglePermission(permission.id)}
                          className="mt-1"
                        />
                        <span>
                          {permission.name}
                          <span className="block text-xs text-muted">{permission.module} / {permission.action}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    {editingRoleId && (
                      <button type="button" onClick={cancelEditingRole} className="w-full rounded-xl border border-line px-3 py-2.5 text-sm font-semibold text-muted">
                        Cancel
                      </button>
                    )}
                    <button type="button" onClick={saveRole} className="btn-primary w-full">
                      {editingRoleId ? "Save permissions" : "Save role"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid gap-3">
                {roles.map((role) => {
                  const memberCount = users.filter((user) => user.role?.id === role.id).length;
                  return (
                    <article key={role.id} className="rounded-[24px] border border-line bg-surface p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <h4 className="text-lg font-semibold">{role.name}</h4>
                          <p className="mt-1 text-sm text-muted">{role.description ?? "No description"}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand">
                            {memberCount} members
                          </span>
                          {role.name !== "DEVELOPER" && <button
                            type="button"
                            onClick={() => startEditingRole(role)}
                            className="rounded-xl border border-line bg-white px-3 py-1 text-xs font-semibold text-ink hover:border-brand hover:text-brand"
                          >
                            Edit permissions
                          </button>}
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {role.name === "DEVELOPER" ? (
                          <span className="text-xs font-medium text-muted">All current permissions</span>
                        ) : (role.permissions ?? []).map((permission) => (
                          <span
                            key={permission.permission.id}
                            className="rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-muted"
                          >
                            {permission.permission.name}
                          </span>
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "outlets" && (
        <div className="rounded-[28px] border border-line bg-white p-5 xl:flex-1 xl:overflow-y-auto">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Manage outlets</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Store className="h-5 w-5 text-brand" aria-hidden="true" />Outlet directory</h3>
            </div>
            <span className="rounded-full bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">
              {outlets.length} records
            </span>
          </div>

          <div className="mt-5 rounded-[24px] border border-line bg-surface p-4">
            <h4 className="flex items-center gap-2 font-semibold"><Plus className="h-4 w-4 text-brand" aria-hidden="true" />Add outlet</h4>
            <div className="mt-4 grid gap-3">
              <input
                value={outletForm.name}
                onChange={(event) => setOutletForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Outlet name"
                className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
              />
              <input
                value={outletForm.address}
                onChange={(event) => setOutletForm((current) => ({ ...current, address: event.target.value }))}
                placeholder="Address"
                className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
              />
              <input
                value={outletForm.phone}
                onChange={(event) => setOutletForm((current) => ({ ...current, phone: event.target.value }))}
                placeholder="Phone"
                className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
              />
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) {
                    setError("Logo must be smaller than 2 MB.");
                    event.target.value = "";
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => setOutletForm((current) => ({ ...current, logoUrl: String(reader.result ?? "") }));
                  reader.readAsDataURL(file);
                }}
                className="block w-full text-sm text-muted file:mr-3 file:rounded-xl file:border-0 file:bg-surface file:px-3 file:py-2 file:text-sm file:font-semibold file:text-ink"
              />
              {outletForm.logoUrl && (
                <img src={outletForm.logoUrl} alt="New outlet logo preview" className="mx-auto h-16 max-w-32 object-contain" />
              )}
              <button type="button" onClick={createOutlet} className="btn-primary w-full">
                Save outlet
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {outlets.map((outlet) => (
              <article key={outlet.id} className="rounded-[24px] border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-lg font-semibold">{outlet.name}</h4>
                    <p className="mt-1 text-sm text-muted">{outlet.address ?? "No address"}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${outlet.isActive === false ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                    {outlet.isActive === false ? "INACTIVE" : "ACTIVE"}
                  </span>
                </div>
                {outlet.logoUrl && (
                  <img src={outlet.logoUrl} alt={`${outlet.name} logo`} className="mt-3 h-12 max-w-32 object-contain" />
                )}
                <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted">
                  <span>Phone: {outlet.phone ?? "Not set"}</span>
                  {outlet.isActive !== false ? (
                    <div className="flex items-center gap-2">
                    <label className="cursor-pointer rounded-xl border border-line px-3 py-2 text-xs font-semibold text-ink transition hover:bg-white">
                      Change logo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (!file) return;
                          if (file.size > 2 * 1024 * 1024) {
                            setError("Logo must be smaller than 2 MB.");
                            event.target.value = "";
                            return;
                          }
                          const reader = new FileReader();
                          reader.onload = () => {
                            void api.updateOutlet(outlet.id, { logoUrl: String(reader.result ?? "") })
                              .then(() => loadAdminData())
                              .then(() => setMessage("Outlet logo updated."))
                              .catch((err) => setError(err instanceof Error ? err.message : "Failed to update logo"));
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => removeOutlet(outlet)}
                      className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                    >
                      Remove
                    </button>
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {activeTab === "third-party-bills" && (
        <div className="rounded-[28px] border border-line bg-white p-5 xl:flex-1 xl:overflow-y-auto">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Configure providers</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Building2 className="h-5 w-5 text-brand" aria-hidden="true" />Third-party bill providers</h3>
            </div>
            <span className="rounded-full bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">{thirdPartyProviders.length} records</span>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[360px_1fr]">
            <div className="rounded-[24px] border border-line bg-surface p-4">
              <h4 className="font-semibold">{editingThirdPartyProviderId ? "Edit provider" : "Add provider"}</h4>
              <div className="mt-4 space-y-3">
                <input value={thirdPartyProviderForm.name} onChange={(event) => setThirdPartyProviderForm((current) => ({ ...current, name: event.target.value }))} placeholder="Provider name" className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none" />
                <input value={thirdPartyProviderForm.referenceLabel} onChange={(event) => setThirdPartyProviderForm((current) => ({ ...current, referenceLabel: event.target.value }))} placeholder="Reference label" className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none" />
                <div className="grid grid-cols-2 gap-3">
                  <input type="number" min="0" step="0.01" value={thirdPartyProviderForm.defaultFee} onChange={(event) => setThirdPartyProviderForm((current) => ({ ...current, defaultFee: event.target.value }))} placeholder="Default fee" className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none" />
                  <input type="number" min="0" step="1" value={thirdPartyProviderForm.sortOrder} onChange={(event) => setThirdPartyProviderForm((current) => ({ ...current, sortOrder: event.target.value }))} placeholder="Sort order" className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none" />
                </div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={thirdPartyProviderForm.isActive} onChange={(event) => setThirdPartyProviderForm((current) => ({ ...current, isActive: event.target.checked }))} /> Active</label>
                <button type="button" onClick={saveThirdPartyProvider} className="btn-primary w-full">{editingThirdPartyProviderId ? "Update provider" : "Save provider"}</button>
                {editingThirdPartyProviderId && <button type="button" onClick={() => { setEditingThirdPartyProviderId(null); setThirdPartyProviderForm({ name: "", referenceLabel: "Account / meter / customer number", defaultFee: "", sortOrder: "0", isActive: true }); }} className="w-full rounded-xl border border-line px-3 py-2 text-sm">Cancel</button>}
              </div>
            </div>

            <div className="space-y-3">
              {thirdPartyProviders.map((provider) => (
                <article key={provider.id} className={`rounded-[24px] border p-4 ${provider.isActive ? "border-line bg-surface" : "border-dashed border-line bg-surface/50 opacity-70"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-semibold">{provider.name}</h4>
                      <p className="mt-1 text-sm text-muted">{provider.referenceLabel}</p>
                      <p className="mt-1 text-xs text-muted">Default fee: Rs. {Number(provider.defaultFee).toFixed(2)} · Order: {provider.sortOrder}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${provider.isActive ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>{provider.isActive ? "ACTIVE" : "INACTIVE"}</span>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button type="button" onClick={() => editThirdPartyProvider(provider)} className="rounded-xl border border-line px-3 py-2 text-xs font-semibold">Edit</button>
                    <button type="button" onClick={() => void api.updateThirdPartyBillProvider(provider.id, { isActive: !provider.isActive }).then(() => loadAdminData())} className="rounded-xl border border-line px-3 py-2 text-xs font-semibold">{provider.isActive ? "Deactivate" : "Activate"}</button>
                  </div>
                </article>
              ))}
              {thirdPartyProviders.length === 0 && <p className="rounded-2xl border border-dashed border-line p-6 text-sm text-muted">No third-party bill providers configured.</p>}
            </div>
          </div>
        </div>
      )}

      {activeTab === "warehouses" && (
        <div className="rounded-[28px] border border-line bg-white p-5 xl:flex-1 xl:overflow-y-auto">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Manage warehouses</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Warehouse className="h-5 w-5 text-brand" aria-hidden="true" />Warehouse directory</h3>
            </div>
            <span className="rounded-full bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">
              {warehouses.length} records
            </span>
          </div>

          <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="rounded-[24px] border border-line bg-surface p-4">
              <h4 className="font-semibold">{editingWarehouseId ? "Edit warehouse" : "Add warehouse"}</h4>
              <div className="mt-4 space-y-3">
                <input
                  value={warehouseForm.name}
                  onChange={(event) => setWarehouseForm((current) => ({ ...current, name: event.target.value }))}
                  placeholder="Warehouse name"
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                />
                <input
                  value={warehouseForm.address}
                  onChange={(event) => setWarehouseForm((current) => ({ ...current, address: event.target.value }))}
                  placeholder="Address"
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                />
                <div className="flex gap-2">
                  <button type="button" onClick={saveWarehouse} className="btn-primary flex-1">
                    {editingWarehouseId ? "Update warehouse" : "Save warehouse"}
                  </button>
                  {editingWarehouseId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWarehouseId(null);
                        setWarehouseForm({ name: "", address: "" });
                      }}
                      className="rounded-xl border border-line px-4 py-2 text-sm font-semibold"
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {warehouses.map((warehouse) => (
                <article key={warehouse.id} className="rounded-[24px] border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="text-lg font-semibold">{warehouse.name}</h4>
                      <p className="mt-1 text-sm text-muted">{warehouse.address ?? "No address"}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${warehouse.isActive === false ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                      {warehouse.isActive === false ? "INACTIVE" : "ACTIVE"}
                    </span>
                  </div>
                  {warehouse.isActive !== false ? (
                    <div className="mt-4 flex gap-2">
                      <button type="button" onClick={() => editWarehouse(warehouse)} className="rounded-xl border border-line px-3 py-2 text-xs font-semibold hover:border-brand hover:text-brand">
                        Edit
                      </button>
                      <button type="button" onClick={() => removeWarehouse(warehouse)} className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                        Remove
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "whatsapp" && (
        <div className="rounded-[28px] border border-line bg-white p-5 xl:flex-1 xl:overflow-y-auto">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Customer notifications</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><MessageCircle className="h-5 w-5 text-brand" aria-hidden="true" />WhatsApp configuration</h3>
            </div>
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${notificationForm.isEnabled ? "bg-emerald-100 text-emerald-700" : "bg-surface text-muted"}`}>
              {notificationForm.isEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>

          <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
            <label className="flex items-center justify-between rounded-[24px] border border-line bg-surface p-4">
              <div>
                <p className="font-semibold">Enable WhatsApp notifications</p>
                <p className="mt-1 text-xs text-muted">Controls POS bills, repair updates, and manual return messages.</p>
              </div>
              <input
                type="checkbox"
                checked={notificationForm.isEnabled}
                onChange={(event) => setNotificationForm((current) => ({ ...current, isEnabled: event.target.checked }))}
                className="h-5 w-5"
              />
            </label>

            <div className="rounded-[24px] border border-line bg-surface p-4">
              <p className="text-sm font-semibold">Credential status</p>
              <p className="mt-2 text-sm text-muted">
                {notificationConfig?.accessTokenConfigured ? "Access token configured" : "Access token not configured"}
              </p>
            </div>

            <input
              value={notificationForm.phoneNumberId}
              onChange={(event) => setNotificationForm((current) => ({ ...current, phoneNumberId: event.target.value }))}
              placeholder="WhatsApp Phone Number ID"
              className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
            />
            <input
              value={notificationForm.businessAccountId}
              onChange={(event) => setNotificationForm((current) => ({ ...current, businessAccountId: event.target.value }))}
              placeholder="WhatsApp Business Account ID"
              className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
            />
            <input
              type="password"
              value={notificationForm.accessToken}
              onChange={(event) => setNotificationForm((current) => ({ ...current, accessToken: event.target.value }))}
              placeholder="Permanent access token"
              className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
            />
            <select
              value={notificationForm.templateLanguage}
              onChange={(event) => setNotificationForm((current) => ({ ...current, templateLanguage: event.target.value }))}
              className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
            >
              <option value="en_US">English (US)</option>
              <option value="en">English</option>
              <option value="si_LK">Sinhala (Sri Lanka)</option>
              <option value="ta_LK">Tamil (Sri Lanka)</option>
            </select>
          </div>

          <button type="button" onClick={saveNotificationConfig} className="btn-primary mt-5">
            Save WhatsApp settings
          </button>
        </div>
      )}

      {activeTab === "activity" && (
        <div className="space-y-4 xl:flex-1 xl:min-h-0">
          <div className="flex flex-col gap-3 rounded-[24px] border border-line bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Audit trail</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Activity className="h-5 w-5 text-brand" aria-hidden="true" />User activity</h3>
            </div>
            <input
              value={auditSearch}
              onChange={(event) => setAuditSearch(event.target.value)}
              placeholder="Search user, action, entity, or path…"
              className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none sm:max-w-sm"
            />
          </div>
          <div className="overflow-hidden rounded-[24px] border border-line bg-white xl:h-[calc(100%-92px)] xl:overflow-y-auto">
            {auditLoading ? (
              <div className="p-5"><LoadingSkeleton variant="table" rows={5} /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-line text-sm">
                  <thead className="sticky top-0 bg-surface text-left text-xs uppercase tracking-[0.12em] text-muted">
                    <tr>
                      <th className="px-4 py-3 font-medium">Time</th>
                      <th className="px-4 py-3 font-medium">User</th>
                      <th className="px-4 py-3 font-medium">Action</th>
                      <th className="px-4 py-3 font-medium">Entity</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="align-top">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ink">{log.user.fullName}</p>
                          <p className="text-xs text-muted">{typeof log.metadata?.activeRole === "string" ? log.metadata.activeRole : log.user.role.name} · {log.ipAddress || "Unknown IP"}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-mono text-xs font-semibold">{log.action}</p>
                          <p className="mt-1 max-w-[260px] truncate text-xs text-muted">{log.method} {log.path}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{log.entityType}</p>
                          {log.entityId && <p className="mt-1 max-w-[180px] truncate font-mono text-xs text-muted">{log.entityId}</p>}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">{log.statusCode}</span>
                        </td>
                        <td className="max-w-[220px] px-4 py-3">
                          <p className="truncate text-xs text-muted" title={log.userAgent || "Unknown"}>{log.userAgent || "Unknown"}</p>
                        </td>
                      </tr>
                    ))}
                    {auditLogs.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">No recorded activity found.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "devices" && (
        <div className="space-y-5 xl:flex-1 xl:overflow-y-auto">
          <div className="rounded-[28px] border border-line bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Manage devices</p>
                <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Smartphone className="h-5 w-5 text-brand" aria-hidden="true" />Device directory</h3>
              </div>
              <span className="rounded-full bg-brand/10 px-3 py-1 text-sm font-semibold text-brand">
                {devices.filter((d) => d.isAllowed && d.isActive).length} active approved
              </span>
            </div>

            <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
              <div className="rounded-[24px] border border-line bg-surface p-4">
                <h4 className="flex items-center gap-2 font-semibold"><Plus className="h-4 w-4 text-brand" aria-hidden="true" />Add device</h4>
                <div className="mt-4 space-y-3">
                  <input
                    value={deviceForm.deviceId}
                    onChange={(event) => setDeviceForm((current) => ({ ...current, deviceId: event.target.value }))}
                    placeholder="Device ID"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  />
                  <input
                    value={deviceForm.label}
                    onChange={(event) => setDeviceForm((current) => ({ ...current, label: event.target.value }))}
                    placeholder="Label (e.g. Counter PC 1)"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  />
                  <input
                    value={deviceForm.platform}
                    onChange={(event) => setDeviceForm((current) => ({ ...current, platform: event.target.value }))}
                    placeholder="Platform (Windows / Android)"
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  />
                  <select
                    value={deviceForm.defaultOutletId}
                    onChange={(event) => setDeviceForm((current) => ({ ...current, defaultOutletId: event.target.value }))}
                    className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                  >
                    <option value="">No default outlet</option>
                    {outlets.map((outlet) => (
                      <option key={outlet.id} value={outlet.id}>{outlet.name}</option>
                    ))}
                  </select>
                  <button type="button" onClick={addDevice} className="btn-primary w-full">
                    Add device
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-[24px] border border-line">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-line text-sm">
                    <thead className="bg-surface text-left text-muted">
                      <tr>
                        <th className="px-4 py-3 font-medium">Device</th>
                        <th className="px-4 py-3 font-medium">Default Outlet</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-white">
                      {devices.map((device) => (
                        <tr key={device.id}>
                          <td className="px-4 py-3">
                            <div>
                              <p className="font-semibold text-ink">{device.label}</p>
                              <p className="mt-1 text-xs text-muted">{device.deviceId}</p>
                              <p className="mt-1 text-xs text-muted">{device.platform || "Unknown"} · Last seen: {device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString() : "-"}</p>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={device.defaultOutletId ?? ""}
                              onChange={(event) => setDeviceDefaultOutlet(device.id, event.target.value || null)}
                              className="min-w-[180px] rounded-xl border border-line bg-white px-3 py-2 text-xs outline-none"
                            >
                              <option value="">No default outlet</option>
                              {outlets.map((outlet) => (
                                <option key={outlet.id} value={outlet.id}>{outlet.name}</option>
                              ))}
                            </select>
                            <p className="mt-1 text-xs text-muted">
                              Current: {device.defaultOutlet?.name ?? "Not assigned"}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-1">
                              <span className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${device.isAllowed ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                                {device.isAllowed ? "APPROVED" : "PENDING"}
                              </span>
                              <span className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${device.isActive ? "bg-sky-100 text-sky-700" : "bg-rose-100 text-rose-700"}`}>
                                {device.isActive ? "ACTIVE" : "BLOCKED"}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => toggleDeviceApproval(device.id)}
                                className="rounded-xl border border-line px-3 py-2 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
                              >
                                {device.isAllowed ? "Set Pending" : "Approve"}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleDeviceActive(device.id)}
                                className="rounded-xl border border-line px-3 py-2 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
                              >
                                {device.isActive ? "Block" : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {devices.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-sm text-muted">
                            No devices yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
