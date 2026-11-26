import type { PrivateAreaActionPageDataRepository } from "../domain/private-area-action-page-data.repository";
import type {
  PrivateAreaAssignmentLine,
  PrivateAreaActionPageData,
  PrivateAreaCatalogOption,
  PrivateAreaChargeLine,
  PrivateAreaPaymentMethod,
  PrivateAreaPaymentMovement,
  PrivateAreaRentalLine,
} from "../domain/private-area-action-page-data";

import {
  toPrivateAreaStatus,
  toPrivateAreaStatusLabel,
} from "@/shared/domain/private-area-status";
import { resolveChargeGroupKind } from "@/shared/domain/charge-group-kind";
import { prisma } from "@/shared/infrastructure/db/prisma";

function decimalToNumber(value: unknown): number {
  if (value === null || value === undefined) {
    return 0;
  }

  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  if (typeof value === "object" && value !== null && "toNumber" in value) {
    return (value as { toNumber: () => number }).toNumber();
  }

  const fallback = Number(value);
  return Number.isNaN(fallback) ? 0 : fallback;
}

function decimalToNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  return decimalToNumber(value);
}

function toPaymentMethod(value: string): PrivateAreaPaymentMethod {
  if (
    value === "CASH" ||
    value === "TRANSFER" ||
    value === "CARD" ||
    value === "CHECK" ||
    value === "OTHER"
  ) {
    return value;
  }

  return "OTHER";
}

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9+]/g, "");
}

function toUserDisplayName(user: {
  firstName: string | null;
  lastName: string | null;
  businessName: string | null;
}): string {
  if (user.businessName && user.businessName.trim().length > 0) {
    return user.businessName.trim();
  }

  const fullName = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
  return fullName.length > 0 ? fullName : "Sin nombre";
}

function resolveRoleBucket(roleName: string | null): "ACTUAL" | "LEGAL" | "INITIAL" {
  const normalized = normalizeKey(roleName ?? "");

  if (normalized.includes("legal")) {
    return "LEGAL";
  }

  if (
    normalized.includes("moral") ||
    normalized.includes("inicial") ||
    normalized.includes("historia")
  ) {
    return "INITIAL";
  }

  return "ACTUAL";
}

function toCatalogOptions(
  rows: Array<{
    id: string;
    name: string;
    initials: string | null;
  }>,
): PrivateAreaCatalogOption[] {
  return rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      initials: row.initials,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

function calculateGeneralMetrics(input: {
  areaM2: number;
  areaIndiviso: number | null;
  m2Original: number | null;
  parentM2ConstructionChildren: number | null;
  projectTotalM2: number | null;
  isChild: boolean;
}): {
  areaM2: number;
  indivisoPercent: number;
  differenceFromOriginalM2: number | null;
} {
  const safeAreaM2 = Number.isFinite(input.areaM2) ? input.areaM2 : 0;

  const denominator = input.isChild
    ? input.parentM2ConstructionChildren
    : input.projectTotalM2;

  const computedIndiviso =
    denominator && denominator > 0
      ? safeAreaM2 / denominator
      : input.areaIndiviso;

  const safeComputedIndiviso =
    computedIndiviso !== null && Number.isFinite(computedIndiviso)
      ? computedIndiviso
      : 0;

  const safeDifference =
    input.m2Original === null
      ? null
      : safeAreaM2 - input.m2Original;

  return {
    areaM2: safeAreaM2,
    indivisoPercent: safeComputedIndiviso,
    differenceFromOriginalM2:
      safeDifference !== null && Number.isFinite(safeDifference)
        ? safeDifference
        : null,
  };
}

function resolveAnnualOrdinaryFee(
  areaCharges: Array<{ amount: unknown; chargeGroup: { name: string } }>,
): number | null {
  if (areaCharges.length === 0) {
    return null;
  }

  const ordinary = areaCharges.find((charge) =>
    charge.chargeGroup.name.toLowerCase().includes("ordinaria"),
  );

  return decimalToNullableNumber((ordinary ?? areaCharges[0]).amount);
}

function toTenantOptions(input: {
  tenantNamesFromUsers: string[];
  commerceNames: string[];
  rentals: Array<{ tenantName: string | null }>;
  currentTenantName: string | null;
}): string[] {
  const byNormalizedKey = new Map<string, string>();
  const addOption = (raw: string | null | undefined) => {
    const trimmed = raw?.trim();
    if (!trimmed) return;
    const key = trimmed.normalize("NFKD").toLowerCase();
    if (!byNormalizedKey.has(key)) {
      byNormalizedKey.set(key, trimmed);
    }
  };

  addOption(input.currentTenantName);

  for (const commerceName of input.commerceNames) {
    addOption(commerceName);
  }

  for (const tenantNameFromUser of input.tenantNamesFromUsers) {
    addOption(tenantNameFromUser);
  }

  for (const rental of input.rentals) {
    addOption(rental.tenantName);
  }

  return Array.from(byNormalizedKey.values()).sort((a, b) => a.localeCompare(b, "es"));
}

export class PrismaPrivateAreaActionPageDataRepository
  implements PrivateAreaActionPageDataRepository
{
  async getById(privateAreaId: string): Promise<PrivateAreaActionPageData | null> {
    const area = await prisma.privateArea.findFirst({
      where: {
        id: privateAreaId,
      },
      select: {
        id: true,
        condominiumId: true,
        legacyId: true,
        name: true,
        code: true,
        lucaPropertyCode: true,
        level: true,
        sortOrder: true,
        zone: true,
        useType: true,
        status: true,
        isFusion: true,
        isActive: true,
        m2Apole: true,
        m2Original: true,
        m2Construction: true,
        m2CommonArea: true,
        m2ConstructionChildren: true,
        m2CommonAreaChildren: true,
        indiviso: true,
        vccc: true,
        m2ConstructionCommonArea: true,
        condominium: {
          select: {
            name: true,
          },
        },
        parentPrivateArea: {
          select: {
            name: true,
            legacyId: true,
            m2ConstructionChildren: true,
          },
        },
        areaCharges: {
          where: {
            isActive: true,
          },
          orderBy: {
            startsAt: "desc",
          },
          select: {
            amount: true,
            chargeGroup: {
              select: {
                name: true,
              },
            },
          },
        },
        incomes: {
          where: {
            isActive: true,
          },
          orderBy: {
            date: "desc",
          },
          select: {
            id: true,
            legacyId: true,
            isActive: true,
            isConfirmed: true,
            externalSource: true,
            date: true,
            paymentMethod: true,
            concept: true,
            reference: true,
            notes: true,
            amount: true,
            chargeGroupId: true,
            chargeGroup: {
              select: {
                name: true,
                chargeType: true,
                kind: true,
              },
            },
            miscCatalog: {
              select: {
                name: true,
              },
            },
          },
        },
        charges: {
          where: {
            isCollectible: true,
          },
          orderBy: [
            {
              periodYear: "desc",
            },
            {
              periodMonth: "desc",
            },
          ],
          select: {
            id: true,
            periodYear: true,
            periodMonth: true,
            amount: true,
            dueDate: true,
            status: true,
            concept: true,
            chargeGroupId: true,
            interestAmount: true,
            discountAmount: true,
            responsibility: true,
            isCollectible: true,
            chargeGroup: {
              select: {
                name: true,
                chargeType: true,
              },
            },
            allocations: {
              select: {
                amount: true,
                payment: {
                  select: {
                    id: true,
                    legacyId: true,
                    paidAt: true,
                    method: true,
                    reference: true,
                    notes: true,
                    amount: true,
                    isVisibleInFinancialSummary: true,
                  },
                },
              },
            },
          },
        },
        rentals: {
          orderBy: {
            startsAt: "desc",
          },
          select: {
            id: true,
            tenantName: true,
            status: true,
            startsAt: true,
            endsAt: true,
            notes: true,
            administrativeContactUser: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                businessName: true,
                email: true,
                phone: true,
              },
            },
            operativeContactUser: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                businessName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
        childPrivateAreas: {
          select: {
            id: true,
          },
        },
        assignments: {
          where: {
            isActive: true,
          },
          select: {
            id: true,
            roleName: true,
            startsAt: true,
            endsAt: true,
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                businessName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
      },
    });

    if (!area) {
      return null;
    }

    const [
      project,
      zoneCatalogs,
      landUseCatalogs,
      users,
      tenantUsers,
      activeCommerces,
      activeUserCommerces,
    ] = await Promise.all([
      prisma.project.findFirst({
        where: {
          condominiumId: area.condominiumId,
          isActive: true,
        },
        select: {
          id: true,
          totalM2: true,
          commonAreasM2: true,
          hasVccc: true,
        },
      }),
      prisma.zoneCatalog.findMany({
        where: {
          condominiumId: area.condominiumId,
          isActive: true,
        },
        select: {
          id: true,
          legacyId: true,
          name: true,
          initials: true,
        },
      }),
      prisma.landUseCatalog.findMany({
        where: {
          condominiumId: area.condominiumId,
          isActive: true,
        },
        select: {
          id: true,
          legacyId: true,
          name: true,
          initials: true,
        },
      }),
      prisma.user.findMany({
        where: {
          condominiumId: area.condominiumId,
          isActive: true,
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          businessName: true,
          email: true,
          phone: true,
        },
      }),
      prisma.user.findMany({
        where: {
          condominiumId: area.condominiumId,
        },
        select: {
          firstName: true,
          lastName: true,
          businessName: true,
        },
      }),
      prisma.commerce.findMany({
        where: {
          condominiumId: area.condominiumId,
          isActive: true,
        },
        select: {
          name: true,
        },
      }),
      prisma.userCommerce.findMany({
        where: {
          condominiumId: area.condominiumId,
          isActive: true,
          user: {
            isActive: true,
          },
        },
        select: {
          commerceName: true,
        },
      }),
    ]);

    const inMemoryAllocationsByChargeId = new Map<string, number>();
    const inMemoryAllocationDatesByChargeId = new Map<string, Set<string>>();

    const getIncomeResponsibility = (inc: any): "COMMERCE" | "OWNER" => {
      const cgName = (inc.chargeGroup?.name || "").toLowerCase();
      const cgType = (inc.chargeGroup?.chargeType || "").toLowerCase();
      const mcName = ((inc as any).miscCatalog?.name || "").toLowerCase();
      const concept = (inc.concept || "").toLowerCase();
      const notes = (inc.notes || "").toLowerCase();

      if (
        cgName.includes("comercio") ||
        cgType.includes("comercio") ||
        cgType === "EXTRA_COMMERCE" ||
        mcName.includes("comercio") ||
        concept.includes("comercio") ||
        notes.includes("comercio")
      ) {
        return "COMMERCE";
      }

      if (
        cgName.includes("propietario") ||
        cgName.includes("condómino") ||
        cgName.includes("condomino") ||
        cgType.includes("condo") ||
        cgType === "EXTRA_CONDO" ||
        mcName.includes("propietario") ||
        concept.includes("propietario") ||
        notes.includes("propietario")
      ) {
        return "OWNER";
      }

      if (area.charges && area.charges.length > 0) {
        const incKind = resolveChargeGroupKind(inc.chargeGroup);
        const matchingCharges = area.charges.filter(
          (c) => resolveChargeGroupKind(c.chargeGroup) === incKind
        );
        const candidateCharges = matchingCharges.length > 0 ? matchingCharges : area.charges;
        const hasCommerce = candidateCharges.some((c) => c.responsibility === "COMMERCE");
        const hasOwner = candidateCharges.some((c) => c.responsibility === "OWNER");

        if (hasCommerce && !hasOwner) return "COMMERCE";
        if (hasOwner && !hasCommerce) return "OWNER";
      }

      return "OWNER";
    };

    const calculateAllocationsForArea = (charges: any[], incomes: any[]) => {
      const sortedCharges = [...charges].sort((a, b) => {
        if (a.periodYear !== b.periodYear) {
          return a.periodYear - b.periodYear;
        }
        if (a.periodMonth !== b.periodMonth) {
          return a.periodMonth - b.periodMonth;
        }
        const aDue = a.dueDate ? new Date(a.dueDate).getTime() : 0;
        const bDue = b.dueDate ? new Date(b.dueDate).getTime() : 0;
        if (aDue !== bDue) {
          return aDue - bDue;
        }
        const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return aCreated - bCreated;
      });

      const sortedIncomes = [...incomes].sort((a, b) => a.date.getTime() - b.date.getTime());

      // Build a set of legacyIds of payments that already have allocations in the database
      const allocatedLegacyIds = new Set<number>();
      for (const charge of charges) {
        for (const alloc of charge.allocations) {
          if (
            alloc.payment.isVisibleInFinancialSummary !== false &&
            alloc.payment.legacyId !== null
          ) {
            allocatedLegacyIds.add(alloc.payment.legacyId);
          }
        }
      }

      for (const income of sortedIncomes) {
        if (income.isActive === false) {
          continue;
        }
        if (
          income.isConfirmed === false &&
          (income.externalSource !== null || income.legacyId !== null)
        ) {
          continue;
        }
        if (income.legacyId !== null && allocatedLegacyIds.has(income.legacyId)) {
          // This income is already represented as a Payment with allocations in the database.
          // Skip simulating it in memory to prevent double-allocation!
          continue;
        }

        const incResp = getIncomeResponsibility(income);
        const incKind = resolveChargeGroupKind(income.chargeGroup);
        let remainingIncome = decimalToNumber(income.amount);

        // Always allocate to the oldest pending charge first (FIFO)
        for (const charge of sortedCharges) {
          if (remainingIncome <= 0.005) break;
          if (charge.responsibility !== incResp) continue;
          if (resolveChargeGroupKind(charge.chargeGroup) !== incKind) continue;

          const dbPaid = charge.allocations.reduce(
            (sum: number, alloc: any) => {
              if (alloc.payment.isVisibleInFinancialSummary === false) return sum;
              return sum + decimalToNumber(alloc.amount);
            },
            0,
          );
          const prevAllocated = inMemoryAllocationsByChargeId.get(charge.id) ?? 0;
          const currentPaid = dbPaid + prevAllocated;

          const chargedAmount = decimalToNumber(charge.amount);
          const interest = decimalToNumber(charge.interestAmount);
          const discount = decimalToNumber(charge.discountAmount);
          const balance = chargedAmount - currentPaid + interest - discount;

          if (balance > 0.005) {
            const allocate = Math.min(remainingIncome, balance);
            inMemoryAllocationsByChargeId.set(charge.id, prevAllocated + allocate);
            remainingIncome -= allocate;

            if (!inMemoryAllocationDatesByChargeId.has(charge.id)) {
              inMemoryAllocationDatesByChargeId.set(charge.id, new Set<string>());
            }
            const date = income.date;
            const day = date.getUTCDate().toString().padStart(2, "0");
            const monthNames = [
              "ene", "feb", "mar", "abr", "may", "jun",
              "jul", "ago", "sep", "oct", "nov", "dic"
            ];
            const month = monthNames[date.getUTCMonth()];
            const year = date.getUTCFullYear();
            inMemoryAllocationDatesByChargeId.get(charge.id)!.add(`${day} ${month} ${year}`);
          }
        }
      }
    };

    calculateAllocationsForArea(area.charges, area.incomes);

    const charges: PrivateAreaChargeLine[] = area.charges.map((charge) => {
      const chargedAmount = decimalToNumber(charge.amount);
      const dbPaidAmount = charge.allocations.reduce((total, allocation) => {
        if (allocation.payment.isVisibleInFinancialSummary === false) {
          return total;
        }
        return total + decimalToNumber(allocation.amount);
      }, 0);
      const inMemoryAllocated = inMemoryAllocationsByChargeId.get(charge.id) ?? 0;
      const paidAmount = dbPaidAmount + inMemoryAllocated;
      const interestAmount = decimalToNumber(charge.interestAmount);
      const discountAmount = decimalToNumber(charge.discountAmount);

      const inMemoryDates = inMemoryAllocationDatesByChargeId.get(charge.id) || new Set<string>();

      const paymentDates = Array.from(
        new Set([
          ...charge.allocations
            .filter((alloc) => alloc.payment.isVisibleInFinancialSummary !== false)
            .map((alloc) => {
              const date = alloc.payment.paidAt;
              const day = date.getUTCDate().toString().padStart(2, "0");
              const monthNames = [
                "ene",
                "feb",
                "mar",
                "abr",
                "may",
                "jun",
                "jul",
                "ago",
                "sep",
                "oct",
                "nov",
                "dic",
              ];
              const month = monthNames[date.getUTCMonth()];
              const year = date.getUTCFullYear();
              return `${day} ${month} ${year}`;
            }),
          ...inMemoryDates,
        ])
      );

      return {
        id: charge.id,
        periodYear: charge.periodYear,
        periodMonth: charge.periodMonth,
        amount: chargedAmount,
        dueDate: charge.dueDate,
        status: charge.status,
        chargeGroupId: charge.chargeGroupId,
        concept: charge.concept,
        chargeGroupName: charge.chargeGroup.name,
        chargeGroupType: charge.chargeGroup.chargeType,
        paidAmount,
        balanceAmount: chargedAmount - paidAmount + interestAmount - discountAmount,
        interestAmount,
        discountAmount,
        responsibility: charge.responsibility,
        paymentDates,
      };
    });

    const paymentMovementsById = new Map<string, PrivateAreaPaymentMovement>();
    const paymentLegacyIds = new Set<number>();

    for (const charge of area.charges) {
      for (const allocation of charge.allocations) {
        const payment = allocation.payment;
        if (payment.isVisibleInFinancialSummary === false) {
          continue;
        }
        if (payment.legacyId !== null) {
          paymentLegacyIds.add(payment.legacyId);
        }
        const allocatedAmount = decimalToNumber(allocation.amount);
        const existing = paymentMovementsById.get(payment.id);

        if (existing) {
          existing.allocatedAmount += allocatedAmount;
          continue;
        }

        paymentMovementsById.set(payment.id, {
          paymentId: payment.id,
          paidAt: payment.paidAt,
          method: toPaymentMethod(payment.method),
          reference: payment.reference,
          notes: payment.notes,
          allocatedAmount,
          paymentTotalAmount: decimalToNumber(payment.amount),
          responsibility: charge.responsibility,
        });
      }
    }

    // Include Incomes that are not tied to charges
    for (const income of area.incomes) {
      if (income.isActive === false) {
        continue;
      }
      if (
        income.isConfirmed === false &&
        (income.externalSource !== null || income.legacyId !== null)
      ) {
        continue;
      }
      if (income.legacyId !== null && paymentLegacyIds.has(income.legacyId)) {
        // Skip duplicate legacy incomes already added as Payments
        continue;
      }
      if (!paymentMovementsById.has(income.id)) {
        const responsibility = getIncomeResponsibility(income);

        paymentMovementsById.set(income.id, {
          paymentId: income.id,
          paidAt: income.date,
          method: toPaymentMethod(income.paymentMethod || "OTHER"),
          reference: (income as any).reference?.trim() || income.concept || "—",
          notes: income.notes,
          allocatedAmount: decimalToNumber(income.amount), // Count the whole income as allocated to the area
          paymentTotalAmount: decimalToNumber(income.amount),
          responsibility,
        });
      }
    }

    const payments = Array.from(paymentMovementsById.values()).sort((a, b) => {
      return b.paidAt.getTime() - a.paidAt.getTime();
    });

    const assignments: PrivateAreaAssignmentLine[] = area.assignments
      .map((assignment) => ({
        id: assignment.id,
        roleName: assignment.roleName,
        roleBucket: resolveRoleBucket(assignment.roleName),
        startsAt: assignment.startsAt,
        endsAt: assignment.endsAt,
        user: {
          id: assignment.user.id,
          name: toUserDisplayName(assignment.user),
          email: assignment.user.email,
          phone: assignment.user.phone,
        },
      }))
      .sort((a, b) => {
        if (a.roleBucket !== b.roleBucket) {
          return a.roleBucket.localeCompare(b.roleBucket);
        }

        return a.user.name.localeCompare(b.user.name, "es");
      });

    const userOptions = users
      .map((user) => ({
        id: user.id,
        name: toUserDisplayName(user),
        email: user.email,
        phone: user.phone,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));

    const tenantNamesFromUsers = tenantUsers
      .map((user) => toUserDisplayName(user))
      .filter((name) => name.trim().length > 0);

    const commerceNames = [
      ...activeCommerces.map((commerce) => commerce.name ?? ""),
      ...activeUserCommerces.map((uc) => uc.commerceName ?? ""),
    ].filter((name) => name.trim().length > 0);

    const latestRentalRecord = area.rentals[0];
    const currentTenantName = latestRentalRecord?.tenantName?.trim() || null;

    const m2ApoleRaw = decimalToNullableNumber(area.m2Apole);
    const m2Original = decimalToNullableNumber(area.m2Original);
    const resolvedM2Area =
      m2ApoleRaw !== null && m2ApoleRaw > 0
        ? m2ApoleRaw
        : (m2Original ?? m2ApoleRaw);
    const areaM2 = resolvedM2Area ?? 0;
    const indiviso = decimalToNullableNumber(area.indiviso);
    const parentM2ConstructionChildren = decimalToNullableNumber(
      area.parentPrivateArea?.m2ConstructionChildren,
    );
    const projectTotalM2 = decimalToNullableNumber(project?.totalM2);
    const projectCommonAreasM2 = decimalToNullableNumber(project?.commonAreasM2);
    const isChild = area.parentPrivateArea !== null;

    const m2ConstructionFromDb = decimalToNullableNumber(area.m2Construction);
    const resolvedM2Construction =
      m2ConstructionFromDb ??
      (m2ApoleRaw !== null && m2ApoleRaw <= areaM2 ? m2ApoleRaw : null);

    const m2CommonAreaFromDb = decimalToNullableNumber(area.m2CommonArea);
    const computedCommonAreaFromProject =
      m2Original !== null &&
      projectTotalM2 !== null &&
      projectCommonAreasM2 !== null &&
      projectTotalM2 > 0
        ? (m2Original / projectTotalM2) * projectCommonAreasM2
        : null;
    const resolvedM2CommonArea =
      m2CommonAreaFromDb ?? computedCommonAreaFromProject;

    const generalMetrics = calculateGeneralMetrics({
      areaM2,
      areaIndiviso: indiviso,
      m2Original,
      parentM2ConstructionChildren,
      projectTotalM2,
      isChild,
    });

    const businessStatus = toPrivateAreaStatus(area.status);

    const rentals: PrivateAreaRentalLine[] = area.rentals.map((rental) => ({
      id: rental.id,
      tenantName: rental.tenantName,
      status: rental.status,
      startsAt: rental.startsAt,
      endsAt: rental.endsAt,
      notes: rental.notes,
      administrativeContactUser: rental.administrativeContactUser
        ? {
            id: rental.administrativeContactUser.id,
            name: toUserDisplayName(rental.administrativeContactUser),
            email: rental.administrativeContactUser.email,
            phone: rental.administrativeContactUser.phone,
          }
        : null,
      operativeContactUser: rental.operativeContactUser
        ? {
            id: rental.operativeContactUser.id,
            name: toUserDisplayName(rental.operativeContactUser),
            email: rental.operativeContactUser.email,
            phone: rental.operativeContactUser.phone,
          }
        : null,
    }));

    const collectibleCharges = area.charges.filter((c) => c.isCollectible);
    let totalPending = 0;
    let hasOlderThanOneMonth = false;

    for (const charge of collectibleCharges) {
      const amount = decimalToNumber(charge.amount);
      const dbPaid = charge.allocations.reduce((total, allocation) => {
        return total + decimalToNumber(allocation.amount);
      }, 0);
      const inMemoryAllocated = inMemoryAllocationsByChargeId.get(charge.id) ?? 0;
      const paid = dbPaid + inMemoryAllocated;
      const interest = decimalToNumber(charge.interestAmount);
      const discount = decimalToNumber(charge.discountAmount);
      const pending = amount - paid - discount + interest;

      if (pending > 0.01) {
        totalPending += pending;
        if (charge.periodYear < 2026 || (charge.periodYear === 2026 && charge.periodMonth < 6)) {
          hasOlderThanOneMonth = true;
        }
      }
    }

    const paymentStatusColor = totalPending > 0.01
      ? (hasOlderThanOneMonth ? "yellow" : "red")
      : "green";

    return {
      privateAreaId: area.id,
      condominiumId: area.condominiumId,
      name: area.name,
      code: area.code,
      lucaPropertyCode: area.lucaPropertyCode,
      level: area.level,
      sortOrder: area.sortOrder,
      zone: area.zone,
      useType: area.useType,
      businessStatus,
      businessStatusLabel: toPrivateAreaStatusLabel(businessStatus),
      parentName: area.parentPrivateArea?.name ?? null,
      isActive: area.isActive,
      condominiumName: area.condominium.name,
      m2Apole: resolvedM2Area,
      m2Original,
      m2Construction: resolvedM2Construction,
      m2CommonArea: resolvedM2CommonArea,
      m2ConstructionChildren: decimalToNullableNumber(area.m2ConstructionChildren),
      m2CommonAreaChildren: decimalToNullableNumber(area.m2CommonAreaChildren),
      m2ConstructionCommonArea: decimalToNullableNumber(area.m2ConstructionCommonArea),
      indiviso,
      vccc: decimalToNullableNumber(area.vccc),
      isFusion: area.isFusion,
      isChild,
      hasChildren: area.childPrivateAreas.length > 0,
      projectHasVccc: project?.hasVccc ?? false,
      generalMetrics,
      zones: toCatalogOptions(zoneCatalogs),
      landUses: toCatalogOptions(landUseCatalogs),
      userOptions,
      tenantOptions: toTenantOptions({
        tenantNamesFromUsers,
        commerceNames,
        rentals: area.rentals,
        currentTenantName,
      }),
      currentTenantName,
      assignments,
      annualOrdinaryFee: resolveAnnualOrdinaryFee(area.areaCharges),
      charges,
      payments,
      rentals,
      paymentStatusColor,
    };
  }
}

