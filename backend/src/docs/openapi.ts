export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "MedLink Healthcare & Emergency Coordination API",
    version: "1.0.0",
    description:
      "REST backend for medical emergency handling, automatic severity triage sorting, hospital/bed/medicine discovery, and remote-area coordination across patients, ambulances, doctors, and hospitals.",
  },
  servers: [{ url: "http://localhost:4000", description: "Local Development Server" }],
  tags: [
    { name: "System", description: "Health check and API schema" },
    { name: "Auth", description: "JWT authentication, profile, and doctor directory" },
    { name: "Emergencies & Triage", description: "SOS intake, explainable triage engine, priority queue, and dispatch" },
    { name: "Facilities & Beds", description: "Nearby hospitals/clinics/pharmacies, bed availability, and medicine stock" },
    { name: "Medicines", description: "Medicine catalog and real-time facility stock lookup" },
    { name: "Ambulances", description: "Fleet status, nearest ETA lookup, GPS updates, and active assignments" },
    { name: "Remote Consultations", description: "Doctor advice threads for remote areas and escalation to emergencies" },
    { name: "Medicine Deliveries", description: "Remote-area medicine distribution, approval, and dispatch" },
    { name: "Dashboard", description: "Aggregated overview for responder and admin control centers" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      Vitals: {
        type: "object",
        properties: {
          heartRate: { type: "number", example: 128 },
          spo2: { type: "number", example: 89 },
          systolicBp: { type: "number", example: 180 },
          diastolicBp: { type: "number", example: 110 },
          temperatureC: { type: "number", example: 38.9 },
          respiratoryRate: { type: "number", example: 26 },
          consciousness: {
            type: "string",
            enum: ["ALERT", "CONFUSED", "DROWSY", "UNRESPONSIVE"],
          },
        },
      },
      RegisterRequest: {
        type: "object",
        required: ["email", "password", "fullName", "phone"],
        properties: {
          email: { type: "string", format: "email", example: "newpatient@medlink.local" },
          password: { type: "string", minLength: 6, example: "Password@123" },
          fullName: { type: "string", example: "Rahul Verma" },
          phone: { type: "string", example: "+91-9899999999" },
          role: {
            type: "string",
            enum: ["PATIENT", "AMBULANCE", "DOCTOR", "HOSPITAL_ADMIN"],
            default: "PATIENT",
          },
          region: { type: "string", example: "Khera Village" },
          latitude: { type: "number", example: 28.84 },
          longitude: { type: "number", example: 77.04 },
          specialty: { type: "string", example: "General Physician" },
          licenseNumber: { type: "string", example: "MED-IND-99999" },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email", example: "dr.sharma@medlink.local" },
          password: { type: "string", example: "Password@123" },
        },
      },
      CreateEmergencyRequest: {
        type: "object",
        required: ["patientName", "patientPhone", "chiefComplaint", "latitude", "longitude"],
        properties: {
          patientName: { type: "string", example: "Sita Devi" },
          patientPhone: { type: "string", example: "+91-9876543210" },
          patientAge: { type: "integer", example: 64 },
          chiefComplaint: { type: "string", example: "Severe chest pain and shortness of breath" },
          symptoms: { type: "array", items: { type: "string" }, example: ["chest_pain", "shortness_of_breath"] },
          vitals: { $ref: "#/components/schemas/Vitals" },
          latitude: { type: "number", example: 28.62 },
          longitude: { type: "number", example: 77.21 },
          locationNote: { type: "string", example: "Near bus stand gate 2" },
          isRemoteArea: { type: "boolean", example: false },
          notes: { type: "string" },
        },
      },
      DispatchRequest: {
        type: "object",
        properties: {
          ambulanceId: { type: "string", format: "uuid" },
          destinationHospitalId: { type: "string", format: "uuid" },
          assignedDoctorId: { type: "string", format: "uuid" },
          autoAssignNearest: { type: "boolean", default: true },
          note: { type: "string", example: "Nearest ALS unit dispatched." },
        },
      },
      UpdateBedsRequest: {
        type: "object",
        required: ["beds"],
        properties: {
          beds: {
            type: "array",
            items: {
              type: "object",
              required: ["bedType", "totalBeds", "availableBeds"],
              properties: {
                bedType: {
                  type: "string",
                  enum: ["GENERAL", "ICU", "EMERGENCY", "OXYGEN", "VENTILATOR", "MATERNITY", "PEDIATRIC"],
                },
                totalBeds: { type: "integer", example: 24 },
                availableBeds: { type: "integer", example: 7 },
              },
            },
          },
        },
      },
      CreateConsultationRequest: {
        type: "object",
        required: ["subject", "symptomsDescription"],
        properties: {
          subject: { type: "string", example: "Child has high fever and rash" },
          symptomsDescription: { type: "string", example: "High fever since yesterday evening in remote village." },
          villageOrRegion: { type: "string", example: "Khera Village" },
          isRemoteArea: { type: "boolean", default: true },
          preferredDoctorId: { type: "string", format: "uuid" },
          urgencyLevel: { type: "string", enum: ["CRITICAL", "HIGH", "MODERATE", "LOW"] },
        },
      },
      CreateDeliveryRequest: {
        type: "object",
        required: ["medicineId", "deliveryAddress", "region", "latitude", "longitude"],
        properties: {
          medicineId: { type: "string", format: "uuid" },
          quantity: { type: "integer", default: 1, example: 2 },
          consultationId: { type: "string", format: "uuid" },
          deliveryAddress: { type: "string", example: "House 12, West Lane, Khera Village" },
          region: { type: "string", example: "Khera Village" },
          isRemoteArea: { type: "boolean", default: true },
          latitude: { type: "number", example: 28.845 },
          longitude: { type: "number", example: 77.04 },
          urgencyLevel: { type: "string", enum: ["CRITICAL", "HIGH", "MODERATE", "LOW"] },
          notes: { type: "string", example: "Urgent insulin refill" },
        },
      },
    },
  },
  paths: {
    "/api/health": {
      get: {
        tags: ["System"],
        summary: "Server and database health check",
        responses: { "200": { description: "Healthy" } },
      },
    },
    "/api/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a new user (PATIENT, DOCTOR, AMBULANCE, or HOSPITAL_ADMIN)",
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/RegisterRequest" } } } },
        responses: { "201": { description: "User created with JWT token" } },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login and obtain JWT Bearer token",
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/LoginRequest" } } } },
        responses: { "200": { description: "Authenticated with JWT token" } },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Auth"],
        security: [{ bearerAuth: [] }],
        summary: "Get current user profile",
        responses: { "200": { description: "User profile" } },
      },
      patch: {
        tags: ["Auth"],
        security: [{ bearerAuth: [] }],
        summary: "Update own phone, location, region, or availability",
        responses: { "200": { description: "Updated profile" } },
      },
    },
    "/api/auth/doctors": {
      get: {
        tags: ["Auth"],
        summary: "List doctors (supports specialty, available, supportsRemoteAdvice filters)",
        parameters: [
          { name: "specialty", in: "query", schema: { type: "string" } },
          { name: "available", in: "query", schema: { type: "boolean" } },
          { name: "supportsRemoteAdvice", in: "query", schema: { type: "boolean" } },
        ],
        responses: { "200": { description: "Doctor directory" } },
      },
    },
    "/api/triage/assess": {
      post: {
        tags: ["Emergencies & Triage"],
        summary: "Preview explainable triage severity score (0-100) without creating a case",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["chiefComplaint"],
                properties: {
                  chiefComplaint: { type: "string", example: "Snake bite on leg" },
                  symptoms: { type: "array", items: { type: "string" }, example: ["snake_bite"] },
                  vitals: { $ref: "#/components/schemas/Vitals" },
                  patientAge: { type: "integer", example: 35 },
                  isRemoteArea: { type: "boolean", example: true },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Triage score, level, reasons, recommended bed & ambulance" } },
      },
    },
    "/api/emergencies": {
      post: {
        tags: ["Emergencies & Triage"],
        summary: "Submit SOS / emergency case (works with or without JWT; auto-triages)",
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateEmergencyRequest" } } } },
        responses: { "201": { description: "Triaged emergency + nearest ambulance/hospital suggestions" } },
      },
      get: {
        tags: ["Emergencies & Triage"],
        security: [{ bearerAuth: [] }],
        summary: "List emergency cases (role-scoped, sorted by severity DESC)",
        responses: { "200": { description: "List of emergency cases" } },
      },
    },
    "/api/emergencies/queue": {
      get: {
        tags: ["Emergencies & Triage"],
        security: [{ bearerAuth: [] }],
        summary: "Live priority-sorted active emergency queue (CRITICAL -> LOW, longest wait first)",
        parameters: [
          { name: "triageLevel", in: "query", schema: { type: "string", enum: ["CRITICAL", "HIGH", "MODERATE", "LOW"] } },
          { name: "isRemoteArea", in: "query", schema: { type: "boolean" } },
          { name: "lat", in: "query", schema: { type: "number" } },
          { name: "lng", in: "query", schema: { type: "number" } },
        ],
        responses: { "200": { description: "Ranked queue with summary counts" } },
      },
    },
    "/api/emergencies/{id}": {
      get: {
        tags: ["Emergencies & Triage"],
        security: [{ bearerAuth: [] }],
        summary: "Get emergency detail with timeline events",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Emergency detail" } },
      },
    },
    "/api/emergencies/{id}/triage": {
      patch: {
        tags: ["Emergencies & Triage"],
        security: [{ bearerAuth: [] }],
        summary: "Manual doctor/admin triage override",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated triage score" } },
      },
    },
    "/api/emergencies/{id}/dispatch": {
      post: {
        tags: ["Emergencies & Triage"],
        security: [{ bearerAuth: [] }],
        summary: "Dispatch ambulance, hospital, and/or doctor (auto-selects nearest if omitted)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/DispatchRequest" } } } },
        responses: { "200": { description: "Resources dispatched" } },
      },
    },
    "/api/emergencies/{id}/status": {
      patch: {
        tags: ["Emergencies & Triage"],
        security: [{ bearerAuth: [] }],
        summary: "Update emergency status (auto-syncs ambulance availability)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Status updated" } },
      },
    },
    "/api/emergencies/{id}/notes": {
      post: {
        tags: ["Emergencies & Triage"],
        security: [{ bearerAuth: [] }],
        summary: "Append coordination note to case timeline",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": { description: "Note added" } },
      },
    },
    "/api/facilities/nearby": {
      get: {
        tags: ["Facilities & Beds"],
        summary: "Search nearby hospitals/clinics/pharmacies with bed & medicine filters",
        parameters: [
          { name: "lat", in: "query", required: true, schema: { type: "number", example: 28.62 } },
          { name: "lng", in: "query", required: true, schema: { type: "number", example: 77.21 } },
          { name: "radiusKm", in: "query", schema: { type: "number", default: 50 } },
          { name: "type", in: "query", schema: { type: "string" } },
          { name: "bedType", in: "query", schema: { type: "string", enum: ["GENERAL", "ICU", "EMERGENCY", "OXYGEN", "VENTILATOR", "MATERNITY", "PEDIATRIC"] } },
          { name: "minAvailableBeds", in: "query", schema: { type: "integer", default: 1 } },
          { name: "medicineName", in: "query", schema: { type: "string" } },
          { name: "medicineId", in: "query", schema: { type: "string" } },
          { name: "emergencyCapable", in: "query", schema: { type: "boolean" } },
          { name: "isRuralOutpost", in: "query", schema: { type: "boolean" } },
        ],
        responses: { "200": { description: "Nearby facilities sorted by distanceKm" } },
      },
    },
    "/api/facilities": {
      get: { tags: ["Facilities & Beds"], summary: "List all facilities", responses: { "200": { description: "Facility list" } } },
      post: {
        tags: ["Facilities & Beds"],
        security: [{ bearerAuth: [] }],
        summary: "Create facility (HOSPITAL_ADMIN)",
        responses: { "201": { description: "Created facility" } },
      },
    },
    "/api/facilities/{id}": {
      get: {
        tags: ["Facilities & Beds"],
        summary: "Get facility detail with beds, medicine stock, doctors, and ambulances",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Facility detail" } },
      },
    },
    "/api/facilities/{id}/beds": {
      patch: {
        tags: ["Facilities & Beds"],
        security: [{ bearerAuth: [] }],
        summary: "Update bed inventory counts",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/UpdateBedsRequest" } } } },
        responses: { "200": { description: "Updated bed inventory" } },
      },
    },
    "/api/facilities/{id}/medicines": {
      patch: {
        tags: ["Facilities & Beds"],
        security: [{ bearerAuth: [] }],
        summary: "Upsert medicine stock quantities at facility",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated medicine stock" } },
      },
    },
    "/api/medicines": {
      get: {
        tags: ["Medicines"],
        summary: "Search medicine catalog",
        parameters: [
          { name: "q", in: "query", schema: { type: "string" } },
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "requiresPrescription", in: "query", schema: { type: "boolean" } },
        ],
        responses: { "200": { description: "Medicine catalog" } },
      },
      post: {
        tags: ["Medicines"],
        security: [{ bearerAuth: [] }],
        summary: "Add medicine to master catalog",
        responses: { "201": { description: "Created medicine" } },
      },
    },
    "/api/medicines/{id}/availability": {
      get: {
        tags: ["Medicines"],
        summary: "Find facilities stocking this medicine (distance-sorted when lat/lng provided)",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
          { name: "lat", in: "query", schema: { type: "number" } },
          { name: "lng", in: "query", schema: { type: "number" } },
        ],
        responses: { "200": { description: "Stocking facilities" } },
      },
    },
    "/api/ambulances": {
      get: { tags: ["Ambulances"], summary: "List all ambulances & rural responder units", responses: { "200": { description: "Ambulance list" } } },
      post: { tags: ["Ambulances"], security: [{ bearerAuth: [] }], summary: "Register ambulance unit", responses: { "201": { description: "Created" } } },
    },
    "/api/ambulances/nearest": {
      get: {
        tags: ["Ambulances"],
        summary: "Find nearest available ambulances with ETA",
        parameters: [
          { name: "lat", in: "query", required: true, schema: { type: "number", example: 28.84 } },
          { name: "lng", in: "query", required: true, schema: { type: "number", example: 77.04 } },
          { name: "type", in: "query", schema: { type: "string", enum: ["BLS", "ALS", "MOBILE_CLINIC", "RURAL_BIKE"] } },
          { name: "isRemoteArea", in: "query", schema: { type: "boolean" } },
          { name: "canDeliverMedicine", in: "query", schema: { type: "boolean" } },
        ],
        responses: { "200": { description: "Nearest ambulances" } },
      },
    },
    "/api/ambulances/{id}/location": {
      patch: {
        tags: ["Ambulances"],
        security: [{ bearerAuth: [] }],
        summary: "Update ambulance live GPS location & status",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated ambulance" } },
      },
    },
    "/api/ambulances/{id}/assignments": {
      get: {
        tags: ["Ambulances"],
        security: [{ bearerAuth: [] }],
        summary: "List active emergencies & medicine deliveries assigned to this ambulance",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Active assignments" } },
      },
    },
    "/api/consultations": {
      post: {
        tags: ["Remote Consultations"],
        security: [{ bearerAuth: [] }],
        summary: "Request medical advice from a professional (auto-prioritized by urgency)",
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateConsultationRequest" } } } },
        responses: { "201": { description: "Consultation created" } },
      },
      get: {
        tags: ["Remote Consultations"],
        security: [{ bearerAuth: [] }],
        summary: "List consultations sorted by urgency DESC",
        responses: { "200": { description: "Consultation list" } },
      },
    },
    "/api/consultations/{id}": {
      get: {
        tags: ["Remote Consultations"],
        security: [{ bearerAuth: [] }],
        summary: "Get consultation thread and linked medicine requests",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Consultation detail" } },
      },
    },
    "/api/consultations/{id}/claim": {
      post: {
        tags: ["Remote Consultations"],
        security: [{ bearerAuth: [] }],
        summary: "Doctor claims an unassigned consultation",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Claimed" } },
      },
    },
    "/api/consultations/{id}/messages": {
      post: {
        tags: ["Remote Consultations"],
        security: [{ bearerAuth: [] }],
        summary: "Send advice, follow-up, or prescription message",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": { description: "Message sent" } },
      },
    },
    "/api/consultations/{id}/status": {
      patch: {
        tags: ["Remote Consultations"],
        security: [{ bearerAuth: [] }],
        summary: "Update consultation status or recommendedAction",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Updated" } },
      },
    },
    "/api/consultations/{id}/escalate": {
      post: {
        tags: ["Remote Consultations"],
        security: [{ bearerAuth: [] }],
        summary: "Escalate remote consultation directly into the priority Emergency Queue",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": { description: "Emergency case created from consultation" } },
      },
    },
    "/api/medicine-deliveries": {
      post: {
        tags: ["Medicine Deliveries"],
        security: [{ bearerAuth: [] }],
        summary: "Request remote-area medicine delivery",
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/CreateDeliveryRequest" } } } },
        responses: { "201": { description: "Delivery request created" } },
      },
      get: {
        tags: ["Medicine Deliveries"],
        security: [{ bearerAuth: [] }],
        summary: "List medicine deliveries sorted by urgency DESC",
        responses: { "200": { description: "Delivery list" } },
      },
    },
    "/api/medicine-deliveries/{id}": {
      get: {
        tags: ["Medicine Deliveries"],
        security: [{ bearerAuth: [] }],
        summary: "Get delivery request detail",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Delivery detail" } },
      },
    },
    "/api/medicine-deliveries/{id}/approve": {
      post: {
        tags: ["Medicine Deliveries"],
        security: [{ bearerAuth: [] }],
        summary: "Doctor approves prescription medicine delivery",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Approved" } },
      },
    },
    "/api/medicine-deliveries/{id}/dispatch": {
      post: {
        tags: ["Medicine Deliveries"],
        security: [{ bearerAuth: [] }],
        summary: "Decrement stock & dispatch nearest ambulance/rural bike unit",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Dispatched" } },
      },
    },
    "/api/medicine-deliveries/{id}/status": {
      patch: {
        tags: ["Medicine Deliveries"],
        security: [{ bearerAuth: [] }],
        summary: "Update delivery status (IN_TRANSIT, DELIVERED, CANCELLED)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Status updated" } },
      },
    },
    "/api/dashboard/overview": {
      get: {
        tags: ["Dashboard"],
        security: [{ bearerAuth: [] }],
        summary: "Aggregated overview for responder / admin dashboards",
        responses: { "200": { description: "Dashboard summary metrics" } },
      },
    },
  },
};
