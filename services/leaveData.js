// In-memory store for employee balances, company holidays, policies, and leave applications
const employees = {
  "EMP101": {
    id: "EMP101",
    name: "Arjun Sharma",
    email: "arjun.sharma@company.com",
    managerEmail: process.env.HR_APPROVER_EMAIL || "manager@company.com",
    balances: {
      casual: 8,
      sick: 6,
      earned: 15
    }
  }
};

const leaveApplications = new Map();

const holidays2026 = [
  { date: "2026-01-26", name: "Republic Day" },
  { date: "2026-03-04", name: "Holi" },
  { date: "2026-05-01", name: "May Day / Labor Day" },
  { date: "2026-08-15", name: "Independence Day" },
  { date: "2026-10-02", name: "Gandhi Jayanti" },
  { date: "2026-11-08", name: "Diwali" },
  { date: "2026-12-25", name: "Christmas Day" }
];

const leavePolicy = {
  casual: "Casual Leave (CL): Max 3 consecutive days. Cannot be clubbed with Earned Leave. Requires 2 days advance notice unless urgent.",
  sick: "Sick Leave (SL): Medical certificate required if exceeding 2 consecutive days. Can be applied on the same day.",
  earned: "Earned Leave (EL): Must be applied at least 7 days in advance. Unused EL carries forward up to 30 days.",
  general: "Weekends (Saturday & Sunday) and public holidays falling between leave dates are not counted toward leave deduction."
};

export function getLeaveBalance(employeeId = "EMP101") {
  const emp = employees[employeeId];
  if (!emp) return { error: "Employee not found." };
  return {
    employee: emp.name,
    balances: emp.balances
  };
}

export function getHolidays(month = null) {
  if (!month) return { year: 2026, holidays: holidays2026 };
  const filtered = holidays2026.filter(h => h.date.includes(`-${String(month).padStart(2, '0')}-`));
  return { year: 2026, month, holidays: filtered };
}

export function getLeavePolicy(category = "all") {
  const key = category.toLowerCase();
  if (leavePolicy[key]) {
    return { category: key, policy: leavePolicy[key] };
  }
  return { policies: leavePolicy };
}

export function deductAndRecordLeave({ employeeId = "EMP101", leaveType, startDate, endDate, days, reason }) {
  const emp = employees[employeeId];
  const type = leaveType.toLowerCase();

  if (!emp) throw new Error("Employee record not found.");
  if (emp.balances[type] === undefined) throw new Error(`Invalid leave type: ${leaveType}`);
  if (emp.balances[type] < days) {
    throw new Error(`Insufficient ${type} leave balance. Available: ${emp.balances[type]}, Requested: ${days}`);
  }

  emp.balances[type] -= days;

  const record = {
    applicationId: `LV-${Math.floor(100000 + Math.random() * 900000)}`,
    employeeId,
    employeeName: emp.name,
    employeeEmail: emp.email,
    managerEmail: emp.managerEmail,
    leaveType: type.toUpperCase(),
    startDate,
    endDate,
    days,
    reason,
    remainingBalance: emp.balances[type],
    status: "PENDING_HR_APPROVAL"
  };

  leaveApplications.set(record.applicationId, record);
  return record;
}

export function getLeaveApplication(applicationId) {
  return leaveApplications.get(applicationId) || null;
}

export function decideLeaveApplication(applicationId, decision, hrNote = "") {
  const app = leaveApplications.get(applicationId);
  if (!app) {
    throw new Error(`Leave application ${applicationId} not found.`);
  }
  if (app.status !== "PENDING_HR_APPROVAL") {
    throw new Error(`Application ${applicationId} is already ${app.status}.`);
  }

  const normalized = decision.toUpperCase();
  if (!["APPROVED", "REJECTED"].includes(normalized)) {
    throw new Error("Decision must be APPROVED or REJECTED.");
  }

  app.status = normalized;
  app.hrNote = hrNote;
  app.decidedAt = new Date().toISOString();

  // Refund balance if HR rejects
  if (normalized === "REJECTED") {
    const emp = employees[app.employeeId];
    const type = app.leaveType.toLowerCase();
    if (emp && emp.balances[type] !== undefined) {
      emp.balances[type] += app.days;
      app.remainingBalance = emp.balances[type];
    }
  }

  return app;
}
