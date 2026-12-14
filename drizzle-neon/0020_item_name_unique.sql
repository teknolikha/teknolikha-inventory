CREATE UNIQUE INDEX "items_name_unique" ON "items" ("organization_id", lower(trim("name")));
