"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  addressAction,
  availabilityAction,
  defaultAddressAction,
  deleteAddressAction,
  profileAction,
  radiusAction,
} from "@/modules/users/actions";
import { vehicleTypes } from "@/modules/users/validation";
import type { Role } from "@/modules/auth/roles";
import { MutationForm, type Field } from "./mutation-form";

export function ProfileForm({
  role,
  name,
  phone,
  profile,
  radius,
}: {
  role: Role;
  name: string;
  phone: string | null;
  profile: Record<string, string | number | null>;
  radius: { min: number; max: number };
}) {
  const fields: Field[] = [
    { name: "name", label: "Full name", value: name },
    {
      name: "phone",
      label: "Mobile number",
      type: "tel",
      value: phone,
      optional: role === "ADMIN",
    },
  ];
  if (role === "SHOPKEEPER" || role === "WHOLESALER") {
    const business = role === "SHOPKEEPER" ? "shopName" : "businessName";
    fields.push(
      {
        name: business,
        label: role === "SHOPKEEPER" ? "Shop name" : "Business name",
        value: profile[business],
      },
      {
        name: "businessDescription",
        label: "Business description",
        type: "textarea",
        optional: true,
        value: profile.businessDescription,
      },
    );
  }
  if (role === "SHOPKEEPER")
    fields.push({
      name: "preferredSearchRadiusKm",
      label: "Search radius (km)",
      type: "number",
      ...radius,
      value: profile.preferredSearchRadiusKm,
    });
  if (role === "WHOLESALER")
    fields.push({
      name: "gstNumber",
      label: "GST number",
      optional: true,
      value: profile.gstNumber,
    });
  if (role === "DELIVERY_PERSON")
    fields.push(
      {
        name: "vehicleType",
        label: "Vehicle type",
        value: profile.vehicleType,
        options: vehicleTypes.map((type) => [
          type,
          type.toLowerCase().replaceAll("_", " "),
        ]),
      },
      {
        name: "vehicleNumber",
        label: "Vehicle registration number",
        value: profile.vehicleNumber,
        optional: true,
      },
      {
        name: "drivingLicenseNumber",
        label: "Add or replace driving licence number",
        type: "password",
        optional: true,
      },
      {
        name: "removeLicense",
        label: "Remove saved driving licence number",
        type: "checkbox",
        optional: true,
      },
    );
  return (
    <MutationForm fields={fields} run={profileAction} submit="Save profile" />
  );
}
export function RadiusForm({
  value,
  min,
  max,
}: {
  value: number;
  min: number;
  max: number;
}) {
  return (
    <MutationForm
      fields={[
        {
          name: "radius",
          label: "Preferred search radius (km)",
          type: "number",
          value,
          min,
          max,
        },
      ]}
      run={(data) => radiusAction(data.radius)}
      submit="Save search radius"
    />
  );
}
export function AvailabilityForm({
  current,
  eligible,
}: {
  current: string;
  eligible: boolean;
}) {
  if (current === "BUSY") return <p>You’re busy on an assignment.</p>;
  if (!eligible && current === "OFFLINE")
    return (
      <p>Complete onboarding and wait for verification before going online.</p>
    );
  const online = current === "AVAILABLE";
  return (
    <MutationForm
      key={current}
      run={() => availabilityAction(online ? "OFFLINE" : "AVAILABLE")}
      submit={online ? "Go offline" : "Go online"}
    />
  );
}

type AddressValues = {
  id: string;
  label: string;
  contactName: string;
  contactPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  village: string | null;
  landmark: string | null;
  city: string | null;
  district: string;
  state: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
  isDefault: boolean;
};
const addressFields: Field[] = [
  { name: "label", label: "Address label" },
  { name: "contactName", label: "Contact name" },
  { name: "contactPhone", label: "Contact mobile", type: "tel" },
  { name: "addressLine1", label: "House number and street" },
  { name: "addressLine2", label: "Address line 2", optional: true },
  { name: "village", label: "Village", optional: true },
  { name: "landmark", label: "Landmark", optional: true },
  { name: "city", label: "Town or city", optional: true },
  { name: "district", label: "District" },
  { name: "state", label: "State" },
  { name: "postalCode", label: "PIN code" },
  { name: "latitude", label: "Latitude", optional: true },
  { name: "longitude", label: "Longitude", optional: true },
];
function AddressForm({
  address,
  contact,
  close,
}: {
  address?: AddressValues;
  contact: { name: string; phone: string | null };
  close: () => void;
}) {
  const values = address ?? {
    contactName: contact.name,
    contactPhone: contact.phone,
  };
  const fields = addressFields.map((field) => ({
    ...field,
    value: values[field.name as keyof typeof values],
  }));
  return (
    <MutationForm
      location
      fields={fields}
      submit={address ? "Save address" : "Add address"}
      run={async (data) => {
        const result = await addressAction(data, address?.id);
        if (!result.error) close();
        return result;
      }}
    >
      <p className="muted">
        Enter a village or a town. You can save an address without sharing
        coordinates.
      </p>
    </MutationForm>
  );
}
export function AddressBook({
  addresses,
  contact,
}: {
  addresses: AddressValues[];
  contact: { name: string; phone: string | null };
}) {
  const [editing, setEditing] = useState<string>();
  const [notice, setNotice] = useState("");
  function close() {
    setEditing(undefined);
    setNotice("Address saved.");
  }
  return (
    <section className="panel address-book">
      <div className="panel-heading">
        <h2>Saved addresses</h2>
        {editing !== "new" && (
          <Button
            variant="outline"
            onClick={() => {
              setEditing("new");
              setNotice("");
            }}
          >
            Add address
          </Button>
        )}
      </div>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {editing === "new" && (
        <div className="address-edit">
          <h3>New address</h3>
          <AddressForm contact={contact} close={close} />
          <Button variant="quiet" onClick={() => setEditing(undefined)}>
            Cancel
          </Button>
        </div>
      )}
      {addresses.length === 0 && editing !== "new" && (
        <p>No addresses saved. Add one to complete your profile.</p>
      )}
      {addresses.map((address) => (
        <article className="address-entry" key={address.id}>
          <h3>
            {address.label}{" "}
            {address.isDefault && <span className="status">Default</span>}
          </h3>
          {editing === address.id ? (
            <div className="address-edit">
              <AddressForm address={address} contact={contact} close={close} />
              <Button variant="quiet" onClick={() => setEditing(undefined)}>
                Cancel
              </Button>
            </div>
          ) : (
            <>
              <p>
                {address.contactName} · {address.contactPhone}
                <br />
                {[
                  address.addressLine1,
                  address.addressLine2,
                  address.landmark,
                  address.village,
                  address.city,
                  address.district,
                  address.state,
                  address.postalCode,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              <div className="actions">
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditing(address.id);
                    setNotice("");
                  }}
                >
                  Edit
                </Button>
                {!address.isDefault && (
                  <MutationForm
                    variant="outline"
                    submit="Set as default"
                    run={() => defaultAddressAction(address.id)}
                  />
                )}
                <MutationForm
                  variant="quiet"
                  submit="Delete"
                  confirm={`Delete the address “${address.label}”?`}
                  run={() => deleteAddressAction(address.id)}
                />
              </div>
            </>
          )}
        </article>
      ))}
    </section>
  );
}
