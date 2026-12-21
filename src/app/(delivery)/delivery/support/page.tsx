import {SupportList} from "@/components/support/pages";
import type {Query} from "@/lib/trade";
export default function Page({searchParams}:{searchParams:Promise<Query>}) {return <SupportList role="DELIVERY_PERSON" searchParams={searchParams}/>;}
