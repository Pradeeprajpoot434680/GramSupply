import {SupportDetail} from "@/components/support/pages";
export default async function Page({params}:{params:Promise<{id:string}>}) {return <SupportDetail role="DELIVERY_PERSON" id={(await params).id}/>;}
