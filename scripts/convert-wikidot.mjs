#!/usr/bin/env node
/**
 * Unified Wikidot -> Spheres Wiki converter CLI entrypoint.
 */
import { runCli } from "./converter/core/cli.mjs";

process.exit(runCli(process.argv.slice(2)));
