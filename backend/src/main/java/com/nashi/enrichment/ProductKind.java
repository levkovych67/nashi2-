package com.nashi.enrichment;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(enumAsRef = true)
public enum ProductKind { RELEASE, BOOK, MERCH, TICKETS, OTHER }
