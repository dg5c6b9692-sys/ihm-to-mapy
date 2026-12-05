import { handleRequest } from "../../../worker/index.js";

export const onRequestGet = ({ request }) => handleRequest(request);
