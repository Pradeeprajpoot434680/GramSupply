import { profileImage, uploadsEnabled } from "@/modules/storage/service";
import { ImageControl } from "@/components/seller/forms";
import Link from "next/link";
import {
  Banknote,
  ClipboardList,
  MapPin,
  Store,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { notFound } from "next/navigation";
import { roles, type Role } from "@/modules/auth/roles";
import { dashboardUser } from "@/lib/authorization";
import {
  countUsersByRole,
  deliveryProfile,
  shopkeeperProfile,
  wholesalerProfile,
} from "@/modules/users/repository";
import { site } from "@/config/site";
import { formatNumber } from "@/lib/utils";
import { defaultAddress, listAddresses } from "@/modules/addresses/repository";
import {
  AddressBook,
  AvailabilityForm,
  ProfileForm,
  RadiusForm,
} from "@/components/forms/account-forms";
import { Categories } from "./market-content";
import { buttonVariants } from "@/components/ui/button";

function EmptyPanel({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <section className="panel empty-panel">
      <span className="icon-tile">
        <Icon size={22} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
    </section>
  );
}
function Status({ value }: { value: string }) {
  return (
    <span className="status">{value.toLowerCase().replaceAll("_", " ")}</span>
  );
}
function Welcome({ name, description }: { name: string; description: string }) {
  return (
    <section className="welcome">
      <h1>Welcome, {name}</h1>
      <p>{description}</p>
    </section>
  );
}

export async function DashboardOverview({ role }: { role: Role }) {
  const user = await dashboardUser(role);
  const path = roles[role].path;
  if (role === "SHOPKEEPER") {
    const [profile, address] = await Promise.all([
      shopkeeperProfile(user.id),
      defaultAddress(user.id),
    ]);
    return (
      <div className="page-stack">
        <Welcome
          name={user.name}
          description={
            profile.shopName ?? "Set up your shop and delivery details."
          }
        />
        <div className="dashboard-grid">
          <section className="panel">
            <h2>Shop profile</h2>
            <p>
              <Status
                value={
                  profile.onboardingCompleted ? "COMPLETE" : "SETUP IN PROGRESS"
                }
              />
            </p>
            <Link href={`${path}/profile`}>Edit shop profile</Link>
          </section>
          <section className="panel">
            <MapPin size={22} className="green" />
            <h2>Delivery address</h2>
            <p>
              {address
                ? `${address.label} · ${address.village ?? address.city ?? address.district}`
                : "Add your shop’s delivery address."}
            </p>
            <Link href={`${path}/addresses`}>Manage addresses</Link>
          </section>
          <section className="panel">
            <h2>Preferred search radius</h2>
            <p className="metric">{profile.preferredSearchRadiusKm} km</p>
            <Link href={`${path}/settings`}>Change radius</Link>
          </section>
        </div>
        <section>
          <h2>Product categories</h2>
          <p>Planned marketplace categories.</p>
          <Categories />
        </section>
        <div className="dashboard-grid">
          <EmptyPanel
            title="Nearby wholesalers"
            description="Store discovery is coming in a later phase."
            icon={Store}
          />
          <EmptyPanel
            title="Recent orders"
            description="Orders will appear here when ordering opens."
            icon={ClipboardList}
          />
        </div>
      </div>
    );
  }
  if (role === "DELIVERY_PERSON") {
    const profile = await deliveryProfile(user.id);
    return (
      <div className="page-stack">
        <Welcome
          name={user.name}
          description="Prepare your delivery partner profile."
        />
        <div className="dashboard-grid">
          <section className="panel">
            <h2>Availability</h2>
            <p>
              <Status value={profile.availabilityStatus} />
            </p>
            <AvailabilityForm
              current={profile.availabilityStatus}
              eligible={
                user.status === "ACTIVE" &&
                profile.verificationStatus === "VERIFIED" &&
                profile.onboardingCompleted
              }
            />
          </section>
          <section className="panel">
            <h2>Verification</h2>
            <p>
              <Status value={profile.verificationStatus} />
            </p>
            <p>Verification is required before accepting assignments.</p>
          </section>
          <section className="panel">
            <h2>Vehicle and profile</h2>
            <p>
              {profile.vehicleType
                ? `${profile.vehicleType.toLowerCase().replaceAll("_", " ")}${profile.vehicleNumber ? ` · ${profile.vehicleNumber}` : ""}`
                : "Add your vehicle details."}
            </p>
            <Status
              value={
                profile.onboardingCompleted ? "COMPLETE" : "SETUP IN PROGRESS"
              }
            />
            <p>
              <Link href={`${path}/onboarding`}>Open onboarding</Link>
            </p>
          </section>
        </div>
        <div className="dashboard-grid">
          <EmptyPanel
            title="Active deliveries"
            description="Assignments will appear here when delivery launches."
            icon={Truck}
          />
          <EmptyPanel
            title="Earnings"
            description="Earnings summaries will be available after delivery launches."
            icon={Banknote}
          />
        </div>
      </div>
    );
  }
  const counts = await countUsersByRole();
  return (
    <div className="page-stack">
      <Welcome name={user.name} description="Marketplace user summary." />
      <div className="dashboard-grid">
        {(Object.keys(roles) as Role[]).map((role) => (
          <section key={role} className="panel">
            <Users size={22} className="green" />
            <h2>{roles[role].title} accounts</h2>
            <p className="metric">{formatNumber(counts[role] ?? 0)}</p>
          </section>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <h2>Store and catalog operations</h2>
          <p>
            <Link href="/admin/stores">Review wholesale stores</Link>
          </p>
          <p>
            <Link href="/admin/catalog">Manage the master catalog</Link>
          </p>
          <p>
            <Link href="/admin/delivery-costs">Manage delivery costs</Link>
          </p>
        </section>
        <EmptyPanel
          title="Orders, payments and revenue"
          description="Business reporting will become available as the marketplace opens."
          icon={Banknote}
        />
      </div>
    </div>
  );
}

const routeSections: Record<Role, readonly string[]> = {
  SHOPKEEPER: ["profile", "addresses", "settings"],
  WHOLESALER: ["profile", "onboarding", "settings"],
  DELIVERY_PERSON: ["profile", "onboarding", "settings"],
  ADMIN: ["profile", "settings"],
};
export async function DashboardSection({
  role,
  section,
}: {
  role: Role;
  section: string;
}) {
  const user = await dashboardUser(role);
  if (!routeSections[role].includes(section)) notFound();
  const path = roles[role].path;
  const contact = { name: user.name, phone: user.phone };
  if (section === "addresses")
    return (
      <div className="page-stack">
        <h1>Delivery addresses</h1>
        <AddressBook
          addresses={await listAddresses(user.id)}
          contact={contact}
        />
      </div>
    );
  if (section === "settings") {
    const shopkeeper =
      role === "SHOPKEEPER" ? await shopkeeperProfile(user.id) : null;
    return (
      <div className="page-stack">
        <h1>Settings</h1>
        <section className="panel">
          <h2>Account</h2>
          <p>{user.email}</p>
          <p>
            Status <Status value={user.status} />
          </p>
          <Link href={`${path}/profile`}>Edit contact details</Link>
        </section>
        {shopkeeper && (
          <section className="panel">
            <h2>Store discovery preferences</h2>
            <RadiusForm
              value={shopkeeper.preferredSearchRadiusKm}
              min={site.radius.min}
              max={site.radius.max}
            />
          </section>
        )}
      </div>
    );
  }
  let profile: Record<string, string | number | null> = {};
  let verification: string | undefined;
  if (role === "SHOPKEEPER") {
    const { shopName, businessDescription, preferredSearchRadiusKm } =
      await shopkeeperProfile(user.id);
    profile = { shopName, businessDescription, preferredSearchRadiusKm };
  }
  if (role === "WHOLESALER") {
    const { businessName, businessDescription, gstNumber, verificationStatus } =
      await wholesalerProfile(user.id);
    profile = { businessName, businessDescription, gstNumber };
    verification = verificationStatus;
  }
  if (role === "DELIVERY_PERSON") {
    const { vehicleType, vehicleNumber, verificationStatus } =
      await deliveryProfile(user.id);
    profile = { vehicleType, vehicleNumber };
    verification = verificationStatus;
  }
  const image = await profileImage(user.id);
  return (
    <div className="page-stack account-page">
      <h1>
        {section === "onboarding"
          ? `${roles[role].title} onboarding`
          : "Your profile"}
      </h1>
      <section className="panel">
        <h2>Contact and profile details</h2>
        <p className="muted">{user.email}</p>
        {verification && (
          <p>
            Verification <Status value={verification} />
          </p>
        )}
        <ProfileForm
          role={role}
          {...contact}
          profile={profile}
          radius={site.radius}
        />
      </section>
      <ImageControl
        kind="profile"
        id={user.id}
        title="Profile photo"
        enabled={uploadsEnabled()}
        images={image ? [{ url: image }] : []}
      />
      {role === "SHOPKEEPER" && (
        <section className="panel">
          <h2>Shop address</h2>
          <p>Save a delivery address to finish setting up your shop profile.</p>
          <Link
            className={buttonVariants("outline")}
            href="/shopkeeper/addresses"
          >
            Manage shop addresses
          </Link>
        </section>
      )}
      {role === "DELIVERY_PERSON" && (
        <AddressBook
          addresses={await listAddresses(user.id)}
          contact={contact}
        />
      )}
      {role === "WHOLESALER" && section === "onboarding" && (
        <section className="panel">
          <h2>Wholesale stores</h2>
          <p>Register your store and submit it for review.</p>
          <Link href="/wholesaler/stores">Manage wholesale stores</Link>
        </section>
      )}
    </div>
  );
}
